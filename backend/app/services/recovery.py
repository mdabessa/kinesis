"""Domain service for weekly muscle volume and joint/tendon recovery tracking."""

from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.enums import MeasurementType, WorkoutSection
from app.models.user import User
from app.models.workout import SessionExercise, WorkoutSession
from app.schemas.recovery import (
    JointRecoveryItem,
    MuscleVolumeItem,
    RecoveryOverviewSummary,
    RecoveryStatus,
    WeeklyRecoveryResponse,
)

BASELINE_JOINTS: tuple[str, ...] = (
    "shoulders",
    "elbows",
    "wrists",
    "hips",
    "spine",
    "knees",
    "ankles",
    "fingers",
)

BASELINE_MUSCLES: tuple[str, ...] = (
    "chest",
    "lats",
    "shoulders",
    "upper_back",
    "triceps",
    "biceps",
    "abs",
    "quads",
    "glutes",
    "hamstrings",
)

PUSH_MUSCLES: frozenset[str] = frozenset({"chest", "upper_chest", "triceps", "front_delts"})
PULL_MUSCLES: frozenset[str] = frozenset({"lats", "upper_back", "biceps", "rear_delts"})


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _format_list(items: list[str]) -> str:
    if len(items) == 1:
        return items[0]
    if len(items) == 2:
        return f"{items[0]} and {items[1]}"
    return f"{', '.join(items[:-1])}, and {items[-1]}"


@dataclass
class _MuscleAgg:
    primary_sets: int = 0
    secondary_sets: int = 0
    session_ids: set[int] = field(default_factory=set)
    last_trained_at: datetime | None = None
    exercise_counts: Counter[str] = field(default_factory=Counter)


@dataclass
class _JointAgg:
    total_sets: int = 0
    high_load_sets: int = 0
    stress_score: float = 0.0
    session_ids: set[int] = field(default_factory=set)
    last_loaded_at: datetime | None = None
    exercise_counts: Counter[str] = field(default_factory=Counter)


def _classify_muscle_status(
    *,
    effective_sets: float,
    hours_since_last: float | None,
    scale: float,
) -> RecoveryStatus:
    if effective_sets <= 0:
        return RecoveryStatus.UNTRAINED
    weekly_eff = effective_sets * scale
    if weekly_eff >= 18.0:
        return RecoveryStatus.CAUTION
    if hours_since_last is not None and hours_since_last < 48.0:
        return RecoveryStatus.RECOVERING
    return RecoveryStatus.FRESH


def _classify_joint_status(
    *,
    total_sets: int,
    high_load_sets: int,
    stress_score: float,
    hours_since_last: float | None,
    scale: float,
) -> RecoveryStatus:
    if total_sets <= 0:
        return RecoveryStatus.UNTRAINED
    weekly_stress = stress_score * scale
    weekly_heavy = high_load_sets * scale
    if (
        weekly_stress >= 24.0
        or weekly_heavy >= 12.0
        or (hours_since_last is not None and hours_since_last < 24.0 and high_load_sets >= 6)
    ):
        return RecoveryStatus.CAUTION
    if hours_since_last is not None and hours_since_last < 48.0 and stress_score >= 2.0:
        return RecoveryStatus.RECOVERING
    return RecoveryStatus.FRESH


def get_weekly_recovery(
    db: Session,
    user: User,
    *,
    days: int = 7,
    as_of: datetime | None = None,
) -> WeeklyRecoveryResponse:
    """Compute muscle volume, joint/tendon stress, and recovery alerts for a rolling window."""
    window_end = _as_utc(as_of) if as_of is not None else datetime.now(UTC)
    window_start = window_end - timedelta(days=days)
    scale = 7.0 / float(days)

    sessions = list(
        db.scalars(
            select(WorkoutSession)
            .options(
                selectinload(WorkoutSession.exercises).selectinload(SessionExercise.exercise),
                selectinload(WorkoutSession.exercises).selectinload(SessionExercise.sets),
            )
            .where(
                WorkoutSession.user_id == user.id,
                WorkoutSession.ended_at.is_not(None),
            )
        ).all()
    )

    muscle_aggs: dict[str, _MuscleAgg] = {m: _MuscleAgg() for m in BASELINE_MUSCLES}
    joint_aggs: dict[str, _JointAgg] = {j: _JointAgg() for j in BASELINE_JOINTS}
    sessions_count = 0
    total_sets = 0

    for session in sessions:
        session_ts = _as_utc(session.started_at)
        if session_ts < window_start or session_ts > window_end:
            continue

        session_had_set = False
        for se in session.exercises:
            ex = se.exercise
            is_mobility_or_cooldown = (
                (ex.movement_family or "").lower() == "mobility"
                or se.section == WorkoutSection.COOLDOWN.value
            )
            is_high_tendon_exercise = (
                (ex.movement_family or "").lower() == "skills"
                or ex.difficulty >= 6
                or (
                    ex.measurement_type
                    in (MeasurementType.HOLD_SECONDS.value, MeasurementType.HOLD_UNILATERAL.value)
                    and ex.difficulty >= 5
                )
            )

            primaries = {m.strip().lower() for m in ex.primary_muscles_json if m.strip()}
            secondaries = {
                m.strip().lower() for m in ex.secondary_muscles_json if m.strip()
            } - primaries
            joints = {j.strip().lower() for j in ex.joints_json if j.strip()}

            for s in se.sets:
                if s.is_skipped:
                    continue
                session_had_set = True
                total_sets += 1

                for m in primaries:
                    agg = muscle_aggs.setdefault(m, _MuscleAgg())
                    agg.primary_sets += 1
                    agg.session_ids.add(session.id)
                    agg.exercise_counts[ex.name] += 1
                    if agg.last_trained_at is None or session_ts > agg.last_trained_at:
                        agg.last_trained_at = session_ts

                for m in secondaries:
                    agg = muscle_aggs.setdefault(m, _MuscleAgg())
                    agg.secondary_sets += 1
                    agg.session_ids.add(session.id)
                    agg.exercise_counts[ex.name] += 1
                    if agg.last_trained_at is None or session_ts > agg.last_trained_at:
                        agg.last_trained_at = session_ts

                if is_mobility_or_cooldown:
                    weight = 0.25
                    is_high_load = False
                elif (
                    is_high_tendon_exercise
                    or (s.weight_kg is not None and s.weight_kg > 0)
                    or s.is_eccentric
                ):
                    weight = 1.5
                    is_high_load = True
                else:
                    weight = 1.0
                    is_high_load = False

                if s.rpe is not None and s.rpe >= 9.0:
                    weight += 0.25
                    if not is_mobility_or_cooldown:
                        is_high_load = True

                for j in joints:
                    j_agg = joint_aggs.setdefault(j, _JointAgg())
                    j_agg.total_sets += 1
                    if is_high_load:
                        j_agg.high_load_sets += 1
                    j_agg.stress_score += weight
                    j_agg.session_ids.add(session.id)
                    j_agg.exercise_counts[ex.name] += 1
                    if j_agg.last_loaded_at is None or session_ts > j_agg.last_loaded_at:
                        j_agg.last_loaded_at = session_ts

        if session_had_set:
            sessions_count += 1

    muscles: list[MuscleVolumeItem] = []
    muscle_eff_map: dict[str, float] = defaultdict(float)
    for muscle, agg in muscle_aggs.items():
        eff = round(agg.primary_sets + 0.5 * agg.secondary_sets, 1)
        muscle_eff_map[muscle] = eff
        hours = (
            round((window_end - agg.last_trained_at).total_seconds() / 3600.0, 1)
            if agg.last_trained_at is not None
            else None
        )
        status = _classify_muscle_status(
            effective_sets=eff, hours_since_last=hours, scale=scale
        )
        top_ex = [name for name, _ in agg.exercise_counts.most_common(3)]
        muscles.append(
            MuscleVolumeItem(
                muscle=muscle,
                primary_sets=agg.primary_sets,
                secondary_sets=agg.secondary_sets,
                effective_sets=eff,
                sessions_count=len(agg.session_ids),
                last_trained_at=agg.last_trained_at,
                hours_since_last=hours,
                status=status,
                top_exercises=top_ex,
            )
        )
    muscles.sort(key=lambda item: (-item.effective_sets, -item.primary_sets, item.muscle))

    joints_list: list[JointRecoveryItem] = []
    for joint, j_agg in joint_aggs.items():
        score = round(j_agg.stress_score, 1)
        hours = (
            round((window_end - j_agg.last_loaded_at).total_seconds() / 3600.0, 1)
            if j_agg.last_loaded_at is not None
            else None
        )
        status = _classify_joint_status(
            total_sets=j_agg.total_sets,
            high_load_sets=j_agg.high_load_sets,
            stress_score=score,
            hours_since_last=hours,
            scale=scale,
        )
        top_ex = [name for name, _ in j_agg.exercise_counts.most_common(3)]
        joints_list.append(
            JointRecoveryItem(
                joint=joint,
                total_sets=j_agg.total_sets,
                high_load_sets=j_agg.high_load_sets,
                stress_score=score,
                sessions_count=len(j_agg.session_ids),
                last_loaded_at=j_agg.last_loaded_at,
                hours_since_last=hours,
                status=status,
                top_exercises=top_ex,
            )
        )
    joints_list.sort(key=lambda item: (-item.stress_score, -item.total_sets, item.joint))

    caution_joint_names = [
        item.joint for item in joints_list if item.status == RecoveryStatus.CAUTION
    ]
    caution_muscles_count = sum(1 for item in muscles if item.status == RecoveryStatus.CAUTION)
    active_muscles = sum(1 for item in muscles if item.effective_sets > 0)
    active_joints = sum(1 for item in joints_list if item.total_sets > 0)

    alerts: list[str] = []
    if sessions_count == 0:
        alerts.append("No completed workouts logged in this window yet.")
    else:
        if caution_joint_names:
            alerts.append(
                f"High joint/tendon load on {_format_list(caution_joint_names)} — "
                "prioritize warm-ups or lighter sets before heavy straight-arm/weighted work."
            )

        push_eff = sum(muscle_eff_map.get(m, 0.0) for m in PUSH_MUSCLES)
        pull_eff = sum(muscle_eff_map.get(m, 0.0) for m in PULL_MUSCLES)
        if push_eff >= 6.0 and push_eff > pull_eff * 2.0:
            alerts.append(
                "Push volume exceeds 2× pull volume in this window — "
                "add pulling work for shoulder balance."
            )
        elif pull_eff >= 6.0 and pull_eff > push_eff * 2.0:
            alerts.append(
                "Pull volume exceeds 2× push volume in this window — "
                "balance with pushing or antagonist work."
            )

        if not alerts:
            alerts.append(
                f"Volume and joint recovery look well-balanced over the last {days} days."
            )

    summary = RecoveryOverviewSummary(
        sessions_count=sessions_count,
        total_sets=total_sets,
        active_muscles=active_muscles,
        active_joints=active_joints,
        caution_joints=len(caution_joint_names),
        caution_muscles=caution_muscles_count,
    )

    return WeeklyRecoveryResponse(
        window_days=days,
        window_start=window_start,
        window_end=window_end,
        summary=summary,
        alerts=alerts,
        joints=joints_list,
        muscles=muscles,
    )
