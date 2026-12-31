"""Conservative rule-based exercise mastery and auto-progression engine."""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.enums import MeasurementType, RelationType
from app.models.exercise import Exercise, ExerciseRelation
from app.models.user import User
from app.models.workout import SessionExercise, WorkoutSession
from app.schemas.exercise import exercise_to_summary
from app.schemas.mastery import (
    ExerciseMasteryItem,
    MasteryCriteria,
    MasteryOverviewResponse,
    MasteryStatus,
    MasterySummaryCounts,
    ProgressionSuggestion,
    SkillTreeEdge,
    SkillTreeResponse,
)
from app.services import equipment as equipment_service
from app.services.exercises import ExerciseNotFoundError

CANONICAL_FAMILY_ORDER: tuple[str, ...] = (
    "push",
    "pull",
    "legs",
    "core",
    "skills",
    "cardio",
    "mobility",
)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _format_target_label(criteria: MasteryCriteria) -> str:
    if criteria.target_reps is not None:
        unit = "/side reps" if criteria.is_unilateral else " reps"
        return f"{criteria.target_sets}×{criteria.target_reps}{unit}"

    seconds = criteria.target_duration_seconds or 0
    if seconds >= 60 and seconds % 60 == 0:
        minutes = seconds // 60
        unit = "m/side" if criteria.is_unilateral else "m"
        return f"{criteria.target_sets}×{minutes}{unit}"
    unit = "s/side hold" if criteria.is_unilateral else "s hold"
    return f"{criteria.target_sets}×{seconds}{unit}"


def _format_joint_list(joints: list[str]) -> str:
    cleaned = [j.strip() for j in joints if j.strip()]
    if not cleaned:
        return "connective tissues"
    if len(cleaned) == 1:
        return cleaned[0]
    if len(cleaned) == 2:
        return f"{cleaned[0]} and {cleaned[1]}"
    return f"{', '.join(cleaned[:-1])}, and {cleaned[-1]}"


def resolve_mastery_criteria(exercise: Exercise) -> MasteryCriteria:
    """Resolve mastery targets and conservative tendon-safety guards for an exercise."""
    mtype = MeasurementType(exercise.measurement_type)
    is_unilateral = mtype in (MeasurementType.REPS_UNILATERAL, MeasurementType.HOLD_UNILATERAL)
    tendon_protective = (
        (exercise.movement_family == "skills")
        or (exercise.difficulty >= 6)
        or (
            mtype in (MeasurementType.HOLD_SECONDS, MeasurementType.HOLD_UNILATERAL)
            and exercise.difficulty >= 5
        )
    )

    raw = exercise.mastery_criteria_json or {}
    target_sets = (
        max(1, int(raw["sets"]))
        if "sets" in raw
        else (1 if mtype == MeasurementType.DURATION_SECONDS else 3)
    )

    target_reps: int | None = None
    target_duration_seconds: int | None = None
    if "reps" in raw:
        target_reps = max(1, int(raw["reps"]))
    elif "duration_seconds" in raw:
        target_duration_seconds = max(1, int(raw["duration_seconds"]))
    elif mtype == MeasurementType.REPS:
        target_reps = 10
    elif mtype == MeasurementType.REPS_UNILATERAL:
        target_reps = 8
    elif mtype == MeasurementType.HOLD_SECONDS:
        target_duration_seconds = 30
    elif mtype == MeasurementType.HOLD_UNILATERAL:
        target_duration_seconds = 20
    else:
        target_duration_seconds = 600

    default_sessions = 4 if tendon_protective else 3
    default_max_rpe = 8.0 if tendon_protective else 8.5

    required_sessions = (
        max(1, int(raw["sessions"])) if "sessions" in raw else default_sessions
    )
    max_rpe = (
        min(10.0, max(1.0, float(raw["max_rpe"]))) if "max_rpe" in raw else default_max_rpe
    )

    return MasteryCriteria(
        target_sets=target_sets,
        target_reps=target_reps,
        target_duration_seconds=target_duration_seconds,
        required_sessions=required_sessions,
        max_rpe=max_rpe,
        tendon_protective=tendon_protective,
        is_unilateral=is_unilateral,
    )


@dataclass
class _SessionAggregate:
    started_at: datetime
    has_non_skipped: bool = False
    clean_qualifying_sets: int = 0
    unassisted_perf_sets: int = 0
    all_perf_sets: int = 0


@dataclass
class _ExerciseEval:
    criteria: MasteryCriteria
    qualifying_dates: set[date] = field(default_factory=set)
    total_sessions: int = 0
    high_rpe_blocked_sessions: int = 0
    assisted_blocked_sessions: int = 0
    last_qualifying_at: datetime | None = None

    @property
    def qualifying_sessions(self) -> int:
        return len(self.qualifying_dates)

    @property
    def is_mastered(self) -> bool:
        return self.qualifying_sessions >= self.criteria.required_sessions


def _set_meets_performance(
    *,
    reps: int | None,
    reps_other_side: int | None,
    duration_seconds: float | None,
    duration_other_side: float | None,
    criteria: MasteryCriteria,
) -> bool:
    if criteria.target_reps is not None:
        if criteria.is_unilateral:
            return (
                reps is not None
                and reps >= criteria.target_reps
                and reps_other_side is not None
                and reps_other_side >= criteria.target_reps
            )
        return reps is not None and reps >= criteria.target_reps

    target_dur = criteria.target_duration_seconds or 0
    if criteria.is_unilateral:
        return (
            duration_seconds is not None
            and duration_seconds >= target_dur
            and duration_other_side is not None
            and duration_other_side >= target_dur
        )
    return duration_seconds is not None and duration_seconds >= target_dur


def _evaluate_exercise_sessions(
    exercise: Exercise,
    criteria: MasteryCriteria,
    entries: list[SessionExercise],
) -> _ExerciseEval:
    result = _ExerciseEval(criteria=criteria)
    if not entries:
        return result

    allow_eccentric = (
        "eccentric" in exercise.slug.lower() or "eccentric" in exercise.name.lower()
    )

    by_session: dict[int, _SessionAggregate] = {}
    for se in entries:
        sess = se.session
        agg = by_session.get(sess.id)
        if agg is None:
            agg = _SessionAggregate(started_at=_as_utc(sess.started_at))
            by_session[sess.id] = agg

        for s in se.sets:
            if s.is_skipped:
                continue
            agg.has_non_skipped = True

            meets_perf = _set_meets_performance(
                reps=s.reps,
                reps_other_side=s.reps_other_side,
                duration_seconds=s.duration_seconds,
                duration_other_side=s.duration_other_side,
                criteria=criteria,
            )
            if not meets_perf:
                continue

            agg.all_perf_sets += 1
            is_assisted = bool(s.band_assistance and s.band_assistance.strip()) or (
                s.is_eccentric and not allow_eccentric
            )
            if is_assisted:
                continue

            agg.unassisted_perf_sets += 1
            is_high_rpe = s.rpe is not None and s.rpe > criteria.max_rpe
            if is_high_rpe:
                continue

            agg.clean_qualifying_sets += 1

    for agg in by_session.values():
        if not agg.has_non_skipped:
            continue
        result.total_sessions += 1

        if agg.clean_qualifying_sets >= criteria.target_sets:
            result.qualifying_dates.add(agg.started_at.date())
            if (
                result.last_qualifying_at is None
                or agg.started_at > result.last_qualifying_at
            ):
                result.last_qualifying_at = agg.started_at
        elif agg.unassisted_perf_sets >= criteria.target_sets:
            result.high_rpe_blocked_sessions += 1
        elif agg.all_perf_sets >= criteria.target_sets:
            result.assisted_blocked_sessions += 1

    return result


def _build_safety_note(candidate: Exercise, *, tendon_protective: bool) -> str:
    joints_label = _format_joint_list(candidate.joints_json)
    if tendon_protective or candidate.difficulty >= 6:
        return (
            f"Tendon-protective intro: start with 2-3 submaximal sets at RPE <= 8 "
            f"while your {joints_label} adapt."
        )
    return (
        f"Ease in with 2-3 controlled sets and keep RPE <= 8 while your "
        f"{joints_label} adapt."
    )


def _compute_all_mastery(
    db: Session,
    user: User,
    *,
    available_equipment: set[str] | None = None,
) -> list[ExerciseMasteryItem]:
    exercises = list(
        db.scalars(
            select(Exercise).where(
                or_(Exercise.owner_user_id.is_(None), Exercise.owner_user_id == user.id)
            )
        ).all()
    )
    exercises_by_id = {ex.id: ex for ex in exercises}

    relations = list(db.scalars(select(ExerciseRelation)).all())

    session_entries = list(
        db.scalars(
            select(SessionExercise)
            .join(WorkoutSession, SessionExercise.session_id == WorkoutSession.id)
            .options(
                selectinload(SessionExercise.session),
                selectinload(SessionExercise.sets),
            )
            .where(
                WorkoutSession.user_id == user.id,
                WorkoutSession.ended_at.is_not(None),
            )
        ).all()
    )
    entries_by_exercise: dict[int, list[SessionExercise]] = defaultdict(list)
    for se in session_entries:
        if se.exercise_id in exercises_by_id:
            entries_by_exercise[se.exercise_id].append(se)

    # Pass 1: evaluate raw mastery counts per visible exercise.
    evals: dict[int, _ExerciseEval] = {}
    for ex in exercises:
        criteria = resolve_mastery_criteria(ex)
        evals[ex.id] = _evaluate_exercise_sessions(
            ex,
            criteria,
            entries_by_exercise.get(ex.id, []),
        )

    # Build relation adjacency maps across visible exercises.
    regressions_of: dict[int, set[int]] = defaultdict(set)
    prerequisites_of: dict[int, set[int]] = defaultdict(set)
    progressions_of: dict[int, list[Exercise]] = defaultdict(list)
    seen_prog_edges: set[tuple[int, int]] = set()

    for rel in relations:
        src_id = rel.from_exercise_id
        dst_id = rel.to_exercise_id
        if src_id not in exercises_by_id or dst_id not in exercises_by_id:
            continue
        if rel.relation_type == RelationType.REGRESSION.value:
            regressions_of[src_id].add(dst_id)
        elif rel.relation_type == RelationType.PROGRESSION.value:
            regressions_of[dst_id].add(src_id)
            if (src_id, dst_id) not in seen_prog_edges:
                seen_prog_edges.add((src_id, dst_id))
                progressions_of[src_id].append(exercises_by_id[dst_id])
        elif rel.relation_type == RelationType.PREREQUISITE.value:
            prerequisites_of[dst_id].add(src_id)

    for candidates in progressions_of.values():
        candidates.sort(key=lambda e: (e.difficulty, e.name.casefold()))

    # Pass 2: assign status, guidance, and conservative progression suggestions.
    statuses: dict[int, MasteryStatus] = {}
    for ex in exercises:
        ev = evals[ex.id]
        if ev.is_mastered:
            statuses[ex.id] = MasteryStatus.MASTERED
        elif ev.total_sessions > 0:
            statuses[ex.id] = MasteryStatus.WORKING_ON
        else:
            prereqs = prerequisites_of.get(ex.id, set())
            regs = regressions_of.get(ex.id, set())
            if prereqs and any(not evals[p_id].is_mastered for p_id in prereqs):
                statuses[ex.id] = MasteryStatus.LOCKED
            elif regs and all(not evals[r_id].is_mastered for r_id in regs):
                statuses[ex.id] = MasteryStatus.LOCKED
            else:
                statuses[ex.id] = MasteryStatus.AVAILABLE

    items: list[ExerciseMasteryItem] = []
    for ex in sorted(
        exercises,
        key=lambda e: ((e.movement_family or "").casefold(), e.difficulty, e.name.casefold()),
    ):
        ev = evals[ex.id]
        criteria = ev.criteria
        status = statuses[ex.id]
        target_label = _format_target_label(criteria)

        if status == MasteryStatus.MASTERED:
            progress_percent = 100
        elif ev.qualifying_sessions <= 0:
            progress_percent = 0
        else:
            progress_percent = min(
                99, round((ev.qualifying_sessions / criteria.required_sessions) * 100)
            )

        suggestion: ProgressionSuggestion | None = None
        if status == MasteryStatus.MASTERED:
            for candidate in progressions_of.get(ex.id, []):
                if statuses[candidate.id] == MasteryStatus.MASTERED:
                    continue
                if available_equipment is not None and not (
                    equipment_service.exercise_matches_equipment(
                        candidate.default_equipment_json, available_equipment
                    )
                ):
                    continue
                reason = (
                    f"Mastered {ev.qualifying_sessions}/{criteria.required_sessions} clean "
                    f"sessions ({target_label}, RPE <= {criteria.max_rpe:g}). "
                    f"Ready to progress to {candidate.name}."
                )
                suggestion = ProgressionSuggestion(
                    from_exercise=exercise_to_summary(ex),
                    to_exercise=exercise_to_summary(candidate),
                    qualifying_sessions=ev.qualifying_sessions,
                    required_sessions=criteria.required_sessions,
                    max_rpe=criteria.max_rpe,
                    tendon_protective=criteria.tendon_protective or candidate.difficulty >= 6,
                    reason=reason,
                    safety_note=_build_safety_note(
                        candidate, tendon_protective=criteria.tendon_protective
                    ),
                )
                break

            guidance = (
                suggestion.reason
                if suggestion is not None
                else (
                    f"Mastered ({ev.qualifying_sessions}/{criteria.required_sessions} clean "
                    f"sessions at {target_label})."
                )
            )
        elif ev.high_rpe_blocked_sessions > 0:
            guidance = (
                f"Hit target volume in {ev.high_rpe_blocked_sessions} session(s) above "
                f"RPE {criteria.max_rpe:g} — repeat with cleaner form "
                f"(RPE <= {criteria.max_rpe:g}) before advancing."
            )
        elif ev.assisted_blocked_sessions > 0:
            guidance = (
                "Hit target volume using assistance or eccentrics — consolidate "
                "unassisted sets to unlock mastery."
            )
        elif status == MasteryStatus.WORKING_ON:
            guidance = (
                f"{ev.qualifying_sessions}/{criteria.required_sessions} clean sessions "
                f"completed toward {target_label} (RPE <= {criteria.max_rpe:g})."
            )
        elif status == MasteryStatus.LOCKED:
            guidance = (
                "Master an earlier regression or prerequisite first for safe joint progression."
            )
        else:
            guidance = (
                f"Ready to train — hit {target_label} cleanly across "
                f"{criteria.required_sessions} sessions (RPE <= {criteria.max_rpe:g}) to master."
            )

        items.append(
            ExerciseMasteryItem(
                exercise_id=ex.id,
                exercise=exercise_to_summary(ex),
                status=status,
                criteria=criteria,
                qualifying_sessions=ev.qualifying_sessions,
                total_sessions=ev.total_sessions,
                progress_percent=progress_percent,
                high_rpe_blocked_sessions=ev.high_rpe_blocked_sessions,
                assisted_blocked_sessions=ev.assisted_blocked_sessions,
                last_qualifying_at=ev.last_qualifying_at,
                guidance=guidance,
                suggestion=suggestion,
            )
        )

    return items


def _resolve_available_equipment(
    db: Session,
    user: User,
    equipment_profile_id: int | None,
) -> set[str] | None:
    if equipment_profile_id is None:
        return None
    profile = equipment_service.get_equipment_profile(db, user, equipment_profile_id)
    return equipment_service.normalize_equipment_set(profile.equipment_json)


def get_mastery_overview(
    db: Session,
    user: User,
    *,
    movement_family: str | None = None,
    status: MasteryStatus | None = None,
    equipment_profile_id: int | None = None,
) -> MasteryOverviewResponse:
    """Return mastery states and conservative auto-progression suggestions."""
    available_equipment = _resolve_available_equipment(db, user, equipment_profile_id)
    all_items = _compute_all_mastery(db, user, available_equipment=available_equipment)

    scoped = all_items
    if movement_family and movement_family.strip():
        target_family = movement_family.strip().lower()
        scoped = [
            item
            for item in scoped
            if (item.exercise.movement_family or "").lower() == target_family
        ]
    if available_equipment is not None:
        scoped = [
            item
            for item in scoped
            if equipment_service.exercise_matches_equipment(
                item.exercise.default_equipment, available_equipment
            )
        ]

    summary = MasterySummaryCounts(
        mastered_count=sum(1 for item in scoped if item.status == MasteryStatus.MASTERED),
        working_on_count=sum(1 for item in scoped if item.status == MasteryStatus.WORKING_ON),
        available_count=sum(1 for item in scoped if item.status == MasteryStatus.AVAILABLE),
        locked_count=sum(1 for item in scoped if item.status == MasteryStatus.LOCKED),
        total_exercises=len(scoped),
    )

    suggestions = [item.suggestion for item in scoped if item.suggestion is not None]
    suggestions.sort(
        key=lambda s: (s.from_exercise.difficulty, s.from_exercise.name.casefold())
    )

    filtered_items = (
        [item for item in scoped if item.status == status] if status is not None else scoped
    )

    return MasteryOverviewResponse(
        summary=summary,
        suggestions=suggestions,
        items=filtered_items,
    )


def get_exercise_mastery(
    db: Session,
    user: User,
    exercise_id: int,
    *,
    equipment_profile_id: int | None = None,
) -> ExerciseMasteryItem:
    """Return computed mastery state and suggestion for a single visible exercise."""
    available_equipment = _resolve_available_equipment(db, user, equipment_profile_id)
    all_items = _compute_all_mastery(db, user, available_equipment=available_equipment)
    for item in all_items:
        if item.exercise_id == exercise_id:
            return item
    raise ExerciseNotFoundError(f"Exercise {exercise_id} not found")


def get_skill_tree(
    db: Session,
    user: User,
    *,
    movement_family: str | None = None,
    equipment_profile_id: int | None = None,
) -> SkillTreeResponse:
    """Return mastery nodes and intra-branch progression/prerequisite/variation edges."""
    available_equipment = _resolve_available_equipment(db, user, equipment_profile_id)
    all_items = _compute_all_mastery(db, user, available_equipment=available_equipment)

    present_families = {
        item.exercise.movement_family.strip().lower()
        for item in all_items
        if item.exercise.movement_family and item.exercise.movement_family.strip()
    }
    ordered_families = [f for f in CANONICAL_FAMILY_ORDER if f in present_families]
    extra_families = sorted(present_families - set(CANONICAL_FAMILY_ORDER))
    available_families = ordered_families + extra_families

    scoped = all_items
    normalized_family: str | None = None
    if movement_family and movement_family.strip():
        normalized_family = movement_family.strip().lower()
        scoped = [
            item
            for item in scoped
            if (item.exercise.movement_family or "").strip().lower() == normalized_family
        ]
    if available_equipment is not None:
        scoped = [
            item
            for item in scoped
            if equipment_service.exercise_matches_equipment(
                item.exercise.default_equipment, available_equipment
            )
        ]

    node_ids = {item.exercise_id for item in scoped}
    summary = MasterySummaryCounts(
        mastered_count=sum(1 for item in scoped if item.status == MasteryStatus.MASTERED),
        working_on_count=sum(1 for item in scoped if item.status == MasteryStatus.WORKING_ON),
        available_count=sum(1 for item in scoped if item.status == MasteryStatus.AVAILABLE),
        locked_count=sum(1 for item in scoped if item.status == MasteryStatus.LOCKED),
        total_exercises=len(scoped),
    )

    allowed_types = (
        RelationType.PROGRESSION.value,
        RelationType.PREREQUISITE.value,
        RelationType.VARIATION.value,
    )
    edges: list[SkillTreeEdge] = []
    if node_ids:
        raw_relations = db.scalars(
            select(ExerciseRelation).where(
                ExerciseRelation.relation_type.in_(allowed_types),
                ExerciseRelation.from_exercise_id.in_(node_ids),
                ExerciseRelation.to_exercise_id.in_(node_ids),
            )
        ).all()
        seen_edges: set[tuple[int, int, str]] = set()
        for rel in raw_relations:
            key = (rel.from_exercise_id, rel.to_exercise_id, rel.relation_type)
            if key in seen_edges:
                continue
            seen_edges.add(key)
            edges.append(
                SkillTreeEdge(
                    id=rel.id,
                    from_exercise_id=rel.from_exercise_id,
                    to_exercise_id=rel.to_exercise_id,
                    relation_type=RelationType(rel.relation_type),
                )
            )
        edges.sort(key=lambda e: (e.relation_type.value, e.from_exercise_id, e.to_exercise_id))

    return SkillTreeResponse(
        movement_family=normalized_family,
        available_families=available_families,
        summary=summary,
        nodes=scoped,
        edges=edges,
    )
