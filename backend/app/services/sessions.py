"""Domain service for workout sessions, sets, and exercise history lookups."""

from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.exercise import Exercise
from app.models.routine import Routine
from app.models.user import User
from app.models.workout import SessionExercise, SessionSet, WorkoutSession
from app.schemas.exercise import exercise_to_summary
from app.schemas.routine import SECTION_ORDER
from app.schemas.session import (
    ExerciseHistoryEntry,
    ExerciseHistoryResponse,
    LastPerformedResponse,
    SessionCompleteRequest,
    SessionCreate,
    SessionExerciseCreate,
    SessionExerciseUpdate,
    SessionSetCreate,
    SessionSetUpdate,
    SessionUpdate,
    session_set_to_read,
)


class SessionNotFoundError(LookupError):
    """Raised when a session, exercise item, or set cannot be found."""


class SessionValidationError(ValueError):
    """Raised when referencing invalid routines or inaccessible exercises."""


class SessionConflictError(RuntimeError):
    """Raised when creating a duplicate external session."""


def _validate_visible_exercises(db: Session, user: User, exercise_ids: list[int]) -> None:
    if not exercise_ids:
        return
    unique_ids = set(exercise_ids)
    visible_ids = set(
        db.scalars(
            select(Exercise.id).where(
                Exercise.id.in_(unique_ids),
                or_(Exercise.owner_user_id.is_(None), Exercise.owner_user_id == user.id),
            )
        ).all()
    )
    missing = sorted(unique_ids - visible_ids)
    if missing:
        raise SessionValidationError(f"Unknown or inaccessible exercise IDs: {missing}")


def _build_set(payload: SessionSetCreate, set_order: int) -> SessionSet:
    return SessionSet(
        set_order=set_order,
        reps=payload.reps,
        reps_other_side=payload.reps_other_side,
        duration_seconds=payload.duration_seconds,
        duration_other_side=payload.duration_other_side,
        weight_kg=payload.weight_kg,
        weight_other_side=payload.weight_other_side,
        length_m=payload.length_m,
        band_assistance=payload.band_assistance,
        tempo=payload.tempo,
        rpe=payload.rpe,
        is_eccentric=payload.is_eccentric,
        is_skipped=payload.is_skipped,
        completed_at=payload.completed_at,
    )


def list_sessions(
    db: Session,
    user: User,
    *,
    routine_id: int | None = None,
    status_filter: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    limit: int = 30,
    offset: int = 0,
) -> tuple[list[WorkoutSession], int]:
    """List workout sessions for the user with optional filters and pagination."""
    base_stmt = select(WorkoutSession).where(WorkoutSession.user_id == user.id)
    if routine_id is not None:
        base_stmt = base_stmt.where(WorkoutSession.routine_id == routine_id)
    if status_filter == "active":
        base_stmt = base_stmt.where(WorkoutSession.ended_at.is_(None))
    elif status_filter == "completed":
        base_stmt = base_stmt.where(WorkoutSession.ended_at.is_not(None))
    if date_from is not None:
        base_stmt = base_stmt.where(WorkoutSession.started_at >= date_from)
    if date_to is not None:
        base_stmt = base_stmt.where(WorkoutSession.started_at <= date_to)

    total = db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    rows = list(
        db.scalars(
            base_stmt.options(
                selectinload(WorkoutSession.exercises).selectinload(SessionExercise.sets)
            )
            .order_by(WorkoutSession.started_at.desc(), WorkoutSession.id.desc())
            .offset(offset)
            .limit(limit)
        ).all()
    )
    return rows, total


def get_session(db: Session, user: User, session_id: int) -> WorkoutSession:
    """Fetch a workout session owned by the user with all nested data."""
    stmt = (
        select(WorkoutSession)
        .options(
            selectinload(WorkoutSession.exercises).selectinload(SessionExercise.exercise),
            selectinload(WorkoutSession.exercises).selectinload(SessionExercise.sets),
        )
        .where(WorkoutSession.id == session_id, WorkoutSession.user_id == user.id)
    )
    session = db.scalar(stmt)
    if session is None:
        raise SessionNotFoundError(f"Session {session_id} not found")
    return session


def create_session(db: Session, user: User, payload: SessionCreate) -> WorkoutSession:
    """Start a session from a routine template or as an ad-hoc/synced workout."""
    if payload.external_source and payload.external_id:
        existing = db.scalar(
            select(WorkoutSession.id).where(
                WorkoutSession.user_id == user.id,
                WorkoutSession.external_source == payload.external_source,
                WorkoutSession.external_id == payload.external_id,
            )
        )
        if existing is not None:
            raise SessionConflictError(
                f"Session already exists for {payload.external_source}:{payload.external_id}"
            )

    routine: Routine | None = None
    if payload.routine_id is not None:
        routine = db.scalar(
            select(Routine)
            .options(selectinload(Routine.exercises))
            .where(Routine.id == payload.routine_id, Routine.user_id == user.id)
        )
        if routine is None:
            raise SessionValidationError(f"Routine {payload.routine_id} not found")

    session_name = payload.name.strip() if payload.name else ""
    if not session_name and routine is not None:
        session_name = routine.name

    session = WorkoutSession(
        user_id=user.id,
        routine_id=routine.id if routine is not None else None,
        name=session_name,
        started_at=payload.started_at or datetime.now(UTC),
        ended_at=payload.ended_at,
        paused_duration_seconds=payload.paused_duration_seconds,
        notes=payload.notes,
        external_source=payload.external_source,
        external_id=payload.external_id,
    )

    if payload.exercises is not None:
        _validate_visible_exercises(db, user, [item.exercise_id for item in payload.exercises])
        for idx, item in enumerate(payload.exercises):
            se = SessionExercise(
                exercise_id=item.exercise_id,
                routine_exercise_id=item.routine_exercise_id,
                section=item.section.value,
                sort_order=item.sort_order if item.sort_order is not None else idx,
                notes=item.notes,
            )
            for s_idx, s_payload in enumerate(item.sets, start=1):
                se.sets.append(_build_set(s_payload, s_payload.set_order or s_idx))
            session.exercises.append(se)
    elif routine is not None:
        ordered_items = sorted(
            routine.exercises,
            key=lambda re: (SECTION_ORDER.get(re.section, 99), re.sort_order, re.id),
        )
        for re_item in ordered_items:
            se = SessionExercise(
                exercise_id=re_item.exercise_id,
                routine_exercise_id=re_item.id,
                section=re_item.section,
                sort_order=re_item.sort_order,
                notes=re_item.notes,
            )
            if payload.prefill_sets:
                for set_num in range(1, re_item.target_sets + 1):
                    se.sets.append(
                        SessionSet(
                            set_order=set_num,
                            reps=re_item.target_reps,
                            duration_seconds=(
                                float(re_item.target_duration_seconds)
                                if re_item.target_duration_seconds is not None
                                else None
                            ),
                            weight_kg=re_item.target_weight_kg,
                        )
                    )
            session.exercises.append(se)

    db.add(session)
    db.commit()
    return get_session(db, user, session.id)


def update_session(
    db: Session,
    user: User,
    session_id: int,
    payload: SessionUpdate,
) -> WorkoutSession:
    """Update session metadata."""
    session = get_session(db, user, session_id)
    for field in ("name", "started_at", "ended_at", "paused_duration_seconds", "notes"):
        if field in payload.model_fields_set:
            value = getattr(payload, field)
            if field == "name" and value is None:
                continue
            if field == "started_at" and value is None:
                continue
            if field == "paused_duration_seconds" and value is None:
                continue
            if field == "notes" and value is None:
                continue
            setattr(session, field, value)
    db.commit()
    return get_session(db, user, session.id)


def complete_session(
    db: Session,
    user: User,
    session_id: int,
    payload: SessionCompleteRequest | None = None,
) -> WorkoutSession:
    """Mark an active session as completed."""
    session = get_session(db, user, session_id)
    session.ended_at = (
        payload.ended_at if payload and payload.ended_at is not None else datetime.now(UTC)
    )
    if payload is not None:
        if payload.paused_duration_seconds is not None:
            session.paused_duration_seconds = payload.paused_duration_seconds
        if payload.notes is not None:
            session.notes = payload.notes
    db.commit()
    return get_session(db, user, session.id)


def delete_session(db: Session, user: User, session_id: int) -> None:
    """Delete a workout session and its nested exercises/sets."""
    session = get_session(db, user, session_id)
    db.delete(session)
    db.commit()


def _get_session_exercise(
    db: Session,
    user: User,
    session_id: int,
    session_exercise_id: int,
) -> SessionExercise:
    stmt = (
        select(SessionExercise)
        .join(WorkoutSession, SessionExercise.session_id == WorkoutSession.id)
        .options(
            selectinload(SessionExercise.exercise),
            selectinload(SessionExercise.sets),
        )
        .where(
            SessionExercise.id == session_exercise_id,
            SessionExercise.session_id == session_id,
            WorkoutSession.user_id == user.id,
        )
    )
    se = db.scalar(stmt)
    if se is None:
        raise SessionNotFoundError(
            f"Session exercise {session_exercise_id} not found in session {session_id}"
        )
    return se


def add_session_exercise(
    db: Session,
    user: User,
    session_id: int,
    payload: SessionExerciseCreate,
) -> SessionExercise:
    """Add an exercise (e.g., extra ad-hoc move) to a session."""
    session = get_session(db, user, session_id)
    _validate_visible_exercises(db, user, [payload.exercise_id])

    existing_in_section = [se for se in session.exercises if se.section == payload.section.value]
    next_order = max((se.sort_order for se in existing_in_section), default=-1) + 1
    se = SessionExercise(
        session_id=session.id,
        exercise_id=payload.exercise_id,
        routine_exercise_id=payload.routine_exercise_id,
        section=payload.section.value,
        sort_order=payload.sort_order if payload.sort_order is not None else next_order,
        notes=payload.notes,
    )
    for idx, s_payload in enumerate(payload.sets, start=1):
        se.sets.append(_build_set(s_payload, s_payload.set_order or idx))
    db.add(se)
    db.commit()
    return _get_session_exercise(db, user, session.id, se.id)


def update_session_exercise(
    db: Session,
    user: User,
    session_id: int,
    session_exercise_id: int,
    payload: SessionExerciseUpdate,
) -> SessionExercise:
    """Update a session exercise (e.g., swap progression mid-workout without touching routine)."""
    se = _get_session_exercise(db, user, session_id, session_exercise_id)
    if "exercise_id" in payload.model_fields_set and payload.exercise_id is not None:
        _validate_visible_exercises(db, user, [payload.exercise_id])
        se.exercise_id = payload.exercise_id
        db.expire(se, ["exercise"])
    if "section" in payload.model_fields_set and payload.section is not None:
        se.section = payload.section.value
    if "sort_order" in payload.model_fields_set and payload.sort_order is not None:
        se.sort_order = payload.sort_order
    if "notes" in payload.model_fields_set and payload.notes is not None:
        se.notes = payload.notes
    db.commit()
    return _get_session_exercise(db, user, session_id, se.id)


def delete_session_exercise(
    db: Session,
    user: User,
    session_id: int,
    session_exercise_id: int,
) -> None:
    """Remove an exercise entry (and its sets) from a session."""
    se = _get_session_exercise(db, user, session_id, session_exercise_id)
    db.delete(se)
    db.commit()


def add_session_set(
    db: Session,
    user: User,
    session_id: int,
    session_exercise_id: int,
    payload: SessionSetCreate,
) -> SessionSet:
    """Append a set to a session exercise."""
    se = _get_session_exercise(db, user, session_id, session_exercise_id)
    next_order = max((s.set_order for s in se.sets), default=0) + 1
    new_set = _build_set(payload, payload.set_order or next_order)
    new_set.session_exercise_id = se.id
    db.add(new_set)
    db.commit()
    db.refresh(new_set)
    return new_set


def update_session_set(
    db: Session,
    user: User,
    session_id: int,
    session_exercise_id: int,
    set_id: int,
    payload: SessionSetUpdate,
) -> SessionSet:
    """Partially update a logged set."""
    _get_session_exercise(db, user, session_id, session_exercise_id)
    item = db.scalar(
        select(SessionSet).where(
            SessionSet.id == set_id,
            SessionSet.session_exercise_id == session_exercise_id,
        )
    )
    if item is None:
        raise SessionNotFoundError(f"Set {set_id} not found")

    for field in payload.model_fields_set:
        value = getattr(payload, field)
        if field in ("set_order", "is_eccentric", "is_skipped") and value is None:
            continue
        setattr(item, field, value)
    db.commit()
    db.refresh(item)
    return item


def delete_session_set(
    db: Session,
    user: User,
    session_id: int,
    session_exercise_id: int,
    set_id: int,
) -> None:
    """Delete a logged set."""
    _get_session_exercise(db, user, session_id, session_exercise_id)
    item = db.scalar(
        select(SessionSet).where(
            SessionSet.id == set_id,
            SessionSet.session_exercise_id == session_exercise_id,
        )
    )
    if item is None:
        raise SessionNotFoundError(f"Set {set_id} not found")
    db.delete(item)
    db.commit()


def _get_visible_exercise(db: Session, user: User, exercise_id: int) -> Exercise:
    ex = db.scalar(
        select(Exercise).where(
            Exercise.id == exercise_id,
            or_(Exercise.owner_user_id.is_(None), Exercise.owner_user_id == user.id),
        )
    )
    if ex is None:
        raise SessionNotFoundError(f"Exercise {exercise_id} not found")
    return ex


def _to_history_entry(se: SessionExercise) -> ExerciseHistoryEntry:
    ordered_sets = sorted(se.sets, key=lambda s: (s.set_order, s.id))
    return ExerciseHistoryEntry(
        session_id=se.session.id,
        session_name=se.session.name,
        started_at=se.session.started_at,
        ended_at=se.session.ended_at,
        session_exercise_id=se.id,
        notes=se.notes,
        sets=[session_set_to_read(s) for s in ordered_sets],
    )


def get_exercise_history(
    db: Session,
    user: User,
    exercise_id: int,
    *,
    limit: int = 20,
    offset: int = 0,
) -> ExerciseHistoryResponse:
    """Return reverse-chronological history and best non-skipped metrics for an exercise."""
    exercise = _get_visible_exercise(db, user, exercise_id)
    rows = list(
        db.scalars(
            select(SessionExercise)
            .join(WorkoutSession, SessionExercise.session_id == WorkoutSession.id)
            .options(
                selectinload(SessionExercise.session),
                selectinload(SessionExercise.sets),
            )
            .where(
                WorkoutSession.user_id == user.id,
                SessionExercise.exercise_id == exercise_id,
            )
            .order_by(WorkoutSession.started_at.desc(), SessionExercise.id.desc())
        ).all()
    )

    best_reps: int | None = None
    best_duration: float | None = None
    best_weight: float | None = None
    for se in rows:
        for s in se.sets:
            if s.is_skipped:
                continue
            if s.reps is not None:
                best_reps = s.reps if best_reps is None else max(best_reps, s.reps)
            if s.duration_seconds is not None:
                best_duration = (
                    s.duration_seconds
                    if best_duration is None
                    else max(best_duration, s.duration_seconds)
                )
            if s.weight_kg is not None:
                best_weight = s.weight_kg if best_weight is None else max(best_weight, s.weight_kg)

    page = rows[offset : offset + limit]
    return ExerciseHistoryResponse(
        exercise_id=exercise.id,
        exercise=exercise_to_summary(exercise),
        entries=[_to_history_entry(se) for se in page],
        total=len(rows),
        best_reps=best_reps,
        best_duration_seconds=best_duration,
        best_weight_kg=best_weight,
    )


def get_exercise_last_performed(
    db: Session,
    user: User,
    exercise_id: int,
    *,
    exclude_session_id: int | None = None,
) -> LastPerformedResponse:
    """Return the most recent session entry containing at least one non-skipped set."""
    _get_visible_exercise(db, user, exercise_id)
    stmt = (
        select(SessionExercise)
        .join(WorkoutSession, SessionExercise.session_id == WorkoutSession.id)
        .options(
            selectinload(SessionExercise.session),
            selectinload(SessionExercise.sets),
        )
        .where(
            WorkoutSession.user_id == user.id,
            SessionExercise.exercise_id == exercise_id,
        )
        .order_by(WorkoutSession.started_at.desc(), SessionExercise.id.desc())
    )
    if exclude_session_id is not None:
        stmt = stmt.where(WorkoutSession.id != exclude_session_id)

    for se in db.scalars(stmt).all():
        if any(not s.is_skipped for s in se.sets):
            return LastPerformedResponse(
                exercise_id=exercise_id,
                entry=_to_history_entry(se),
            )
    return LastPerformedResponse(exercise_id=exercise_id, entry=None)
