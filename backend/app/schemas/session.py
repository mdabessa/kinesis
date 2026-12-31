"""Pydantic schemas and converters for workout sessions, sets, and exercise history."""

from datetime import UTC, datetime

from pydantic import BaseModel, Field

from app.models.enums import WorkoutSection
from app.models.workout import SessionExercise, SessionSet, WorkoutSession
from app.schemas.exercise import ExerciseSummary, exercise_to_summary
from app.schemas.routine import SECTION_ORDER


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _compute_active_duration_seconds(session: WorkoutSession) -> int | None:
    if session.ended_at is None:
        return None
    elapsed = int((_as_utc(session.ended_at) - _as_utc(session.started_at)).total_seconds())
    return max(0, elapsed - session.paused_duration_seconds)


class SessionSetCreate(BaseModel):
    """Payload to record a single set within a session exercise."""

    set_order: int | None = Field(default=None, ge=1)
    reps: int | None = Field(default=None, ge=0, le=5000)
    reps_other_side: int | None = Field(default=None, ge=0, le=5000)
    duration_seconds: float | None = Field(default=None, ge=0.0, le=86400.0)
    duration_other_side: float | None = Field(default=None, ge=0.0, le=86400.0)
    weight_kg: float | None = Field(default=None, ge=0.0, le=500.0)
    weight_other_side: float | None = Field(default=None, ge=0.0, le=500.0)
    length_m: float | None = Field(default=None, ge=0.0, le=100.0)
    band_assistance: str | None = Field(default=None, max_length=64)
    tempo: str | None = Field(default=None, max_length=32)
    rpe: float | None = Field(default=None, ge=1.0, le=10.0)
    is_eccentric: bool = False
    is_skipped: bool = False
    completed_at: datetime | None = None


class SessionSetUpdate(BaseModel):
    """Partial update payload for a logged set."""

    set_order: int | None = Field(default=None, ge=1)
    reps: int | None = Field(default=None, ge=0, le=5000)
    reps_other_side: int | None = Field(default=None, ge=0, le=5000)
    duration_seconds: float | None = Field(default=None, ge=0.0, le=86400.0)
    duration_other_side: float | None = Field(default=None, ge=0.0, le=86400.0)
    weight_kg: float | None = Field(default=None, ge=0.0, le=500.0)
    weight_other_side: float | None = Field(default=None, ge=0.0, le=500.0)
    length_m: float | None = Field(default=None, ge=0.0, le=100.0)
    band_assistance: str | None = Field(default=None, max_length=64)
    tempo: str | None = Field(default=None, max_length=32)
    rpe: float | None = Field(default=None, ge=1.0, le=10.0)
    is_eccentric: bool | None = None
    is_skipped: bool | None = None
    completed_at: datetime | None = None


class SessionSetRead(BaseModel):
    """Serialized workout set row."""

    id: int
    set_order: int
    reps: int | None
    reps_other_side: int | None
    duration_seconds: float | None
    duration_other_side: float | None
    weight_kg: float | None
    weight_other_side: float | None
    length_m: float | None
    band_assistance: str | None
    tempo: str | None
    rpe: float | None
    is_eccentric: bool
    is_skipped: bool
    completed_at: datetime | None


class SessionExerciseCreate(BaseModel):
    """Payload to add an exercise entry (planned or ad-hoc extra) to a session."""

    exercise_id: int
    routine_exercise_id: int | None = None
    section: WorkoutSection = WorkoutSection.MAIN
    sort_order: int | None = Field(default=None, ge=0)
    notes: str = ""
    sets: list[SessionSetCreate] = Field(default_factory=list)


class SessionExerciseUpdate(BaseModel):
    """Partial update payload for a session exercise (supports mid-workout progression swap)."""

    exercise_id: int | None = None
    section: WorkoutSection | None = None
    sort_order: int | None = Field(default=None, ge=0)
    notes: str | None = None


class SessionExerciseRead(BaseModel):
    """Serialized exercise performed in a session along with its sets."""

    id: int
    exercise_id: int
    exercise: ExerciseSummary
    routine_exercise_id: int | None
    section: WorkoutSection
    sort_order: int
    notes: str
    sets: list[SessionSetRead]


class SessionCreate(BaseModel):
    """Payload to start an active session or record a completed/synced session."""

    routine_id: int | None = None
    name: str | None = Field(default=None, max_length=160)
    started_at: datetime | None = None
    ended_at: datetime | None = None
    paused_duration_seconds: int = Field(default=0, ge=0)
    notes: str = ""
    external_source: str | None = Field(default=None, max_length=64)
    external_id: str | None = Field(default=None, max_length=128)
    prefill_sets: bool = False
    exercises: list[SessionExerciseCreate] | None = None


class SessionUpdate(BaseModel):
    """Partial update payload for session metadata."""

    name: str | None = Field(default=None, max_length=160)
    started_at: datetime | None = None
    ended_at: datetime | None = None
    paused_duration_seconds: int | None = Field(default=None, ge=0)
    notes: str | None = None


class SessionCompleteRequest(BaseModel):
    """Optional overrides when marking a session completed."""

    ended_at: datetime | None = None
    paused_duration_seconds: int | None = Field(default=None, ge=0)
    notes: str | None = None


class SessionSummary(BaseModel):
    """Compact workout session summary for history lists."""

    id: int
    routine_id: int | None
    name: str
    started_at: datetime
    ended_at: datetime | None
    paused_duration_seconds: int
    active_duration_seconds: int | None
    notes: str
    exercise_count: int
    total_sets: int
    completed_sets: int
    is_completed: bool


class SessionRead(SessionSummary):
    """Full workout session detail including ordered exercises and sets."""

    exercises: list[SessionExerciseRead]


class SessionListResponse(BaseModel):
    """Paginated list of workout sessions."""

    items: list[SessionSummary]
    total: int
    limit: int
    offset: int


class ExerciseHistoryEntry(BaseModel):
    """One historical session occurrence for a specific exercise."""

    session_id: int
    session_name: str
    started_at: datetime
    ended_at: datetime | None
    session_exercise_id: int
    notes: str
    sets: list[SessionSetRead]


class ExerciseHistoryResponse(BaseModel):
    """Paginated per-exercise history along with personal best highlights."""

    exercise_id: int
    exercise: ExerciseSummary
    entries: list[ExerciseHistoryEntry]
    total: int
    best_reps: int | None
    best_duration_seconds: float | None
    best_weight_kg: float | None


class LastPerformedResponse(BaseModel):
    """Most recent performed sets for an exercise (for active workout cues)."""

    exercise_id: int
    entry: ExerciseHistoryEntry | None


def session_set_to_read(item: SessionSet) -> SessionSetRead:
    """Convert an ORM SessionSet into SessionSetRead."""
    return SessionSetRead(
        id=item.id,
        set_order=item.set_order,
        reps=item.reps,
        reps_other_side=item.reps_other_side,
        duration_seconds=item.duration_seconds,
        duration_other_side=item.duration_other_side,
        weight_kg=item.weight_kg,
        weight_other_side=item.weight_other_side,
        length_m=item.length_m,
        band_assistance=item.band_assistance,
        tempo=item.tempo,
        rpe=item.rpe,
        is_eccentric=item.is_eccentric,
        is_skipped=item.is_skipped,
        completed_at=item.completed_at,
    )


def session_exercise_to_read(item: SessionExercise) -> SessionExerciseRead:
    """Convert an ORM SessionExercise into SessionExerciseRead."""
    ordered_sets = sorted(item.sets, key=lambda s: (s.set_order, s.id))
    return SessionExerciseRead(
        id=item.id,
        exercise_id=item.exercise_id,
        exercise=exercise_to_summary(item.exercise),
        routine_exercise_id=item.routine_exercise_id,
        section=WorkoutSection(item.section),
        sort_order=item.sort_order,
        notes=item.notes,
        sets=[session_set_to_read(s) for s in ordered_sets],
    )


def _session_counts(session: WorkoutSession) -> tuple[int, int, int]:
    ex_count = len(session.exercises)
    total_sets = 0
    completed_sets = 0
    for ex in session.exercises:
        for s in ex.sets:
            total_sets += 1
            if s.completed_at is not None and not s.is_skipped:
                completed_sets += 1
    return ex_count, total_sets, completed_sets


def session_to_summary(session: WorkoutSession) -> SessionSummary:
    """Convert an ORM WorkoutSession into SessionSummary."""
    ex_count, total_sets, completed_sets = _session_counts(session)
    return SessionSummary(
        id=session.id,
        routine_id=session.routine_id,
        name=session.name,
        started_at=session.started_at,
        ended_at=session.ended_at,
        paused_duration_seconds=session.paused_duration_seconds,
        active_duration_seconds=_compute_active_duration_seconds(session),
        notes=session.notes,
        exercise_count=ex_count,
        total_sets=total_sets,
        completed_sets=completed_sets,
        is_completed=session.ended_at is not None,
    )


def session_to_read(session: WorkoutSession) -> SessionRead:
    """Convert an ORM WorkoutSession into SessionRead with ordered exercises & sets."""
    ordered_ex = sorted(
        session.exercises,
        key=lambda se: (SECTION_ORDER.get(se.section, 99), se.sort_order, se.id),
    )
    ex_count, total_sets, completed_sets = _session_counts(session)
    return SessionRead(
        id=session.id,
        routine_id=session.routine_id,
        name=session.name,
        started_at=session.started_at,
        ended_at=session.ended_at,
        paused_duration_seconds=session.paused_duration_seconds,
        active_duration_seconds=_compute_active_duration_seconds(session),
        notes=session.notes,
        exercise_count=ex_count,
        total_sets=total_sets,
        completed_sets=completed_sets,
        is_completed=session.ended_at is not None,
        exercises=[session_exercise_to_read(se) for se in ordered_ex],
    )
