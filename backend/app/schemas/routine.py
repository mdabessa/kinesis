"""Pydantic schemas and converters for workout routine templates."""

from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.models.enums import WorkoutSection
from app.models.routine import Routine, RoutineExercise
from app.schemas.exercise import ExerciseSummary, exercise_to_summary
from app.services.equipment import routine_required_equipment

SECTION_ORDER: dict[str, int] = {
    WorkoutSection.WARMUP.value: 0,
    WorkoutSection.MAIN.value: 1,
    WorkoutSection.COOLDOWN.value: 2,
}


def _validate_weekdays(days: list[int]) -> list[int]:
    for day in days:
        if day < 0 or day > 6:
            raise ValueError("Weekdays must be integers between 0 (Mon) and 6 (Sun)")
    return sorted(set(days))


class RoutineExerciseInput(BaseModel):
    """Planned exercise prescription entry within a routine create/update payload."""

    exercise_id: int
    section: WorkoutSection = WorkoutSection.MAIN
    sort_order: int | None = Field(default=None, ge=0)
    target_sets: int = Field(default=3, ge=1, le=50)
    target_reps: int | None = Field(default=None, ge=1, le=1000)
    target_duration_seconds: int | None = Field(default=None, ge=1, le=86400)
    target_weight_kg: float | None = Field(default=None, ge=0.0, le=500.0)
    target_rest_seconds: int | None = Field(default=None, ge=0, le=3600)
    equipment_override: str | None = Field(default=None, max_length=80)
    notes: str = ""


class RoutineExerciseRead(BaseModel):
    """Serialized planned exercise item inside a routine."""

    id: int
    exercise_id: int
    exercise: ExerciseSummary
    section: WorkoutSection
    sort_order: int
    target_sets: int
    target_reps: int | None
    target_duration_seconds: int | None
    target_weight_kg: float | None
    target_rest_seconds: int | None
    equipment_override: str | None
    notes: str


class RoutineCreate(BaseModel):
    """Payload to create a new routine template."""

    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    scheduled_weekdays: list[int] = Field(default_factory=list)
    exercises: list[RoutineExerciseInput] = Field(default_factory=list)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Routine name cannot be blank")
        return cleaned

    @field_validator("scheduled_weekdays")
    @classmethod
    def _check_weekdays(cls, value: list[int]) -> list[int]:
        return _validate_weekdays(value)


class RoutineUpdate(BaseModel):
    """Partial update payload for an existing routine template."""

    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    scheduled_weekdays: list[int] | None = None
    is_archived: bool | None = None
    exercises: list[RoutineExerciseInput] | None = None

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Routine name cannot be blank")
        return cleaned

    @field_validator("scheduled_weekdays")
    @classmethod
    def _check_weekdays(cls, value: list[int] | None) -> list[int] | None:
        if value is None:
            return None
        return _validate_weekdays(value)


class RoutineDuplicateRequest(BaseModel):
    """Optional override payload when duplicating a routine."""

    name: str | None = Field(default=None, min_length=1, max_length=160)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Routine name cannot be blank")
        return cleaned


class RoutineSummary(BaseModel):
    """Compact routine summary for list screens."""

    id: int
    name: str
    description: str
    scheduled_weekdays: list[int]
    is_archived: bool
    exercise_count: int
    section_counts: dict[str, int]
    required_equipment: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class RoutineRead(RoutineSummary):
    """Full routine template with ordered exercises."""

    exercises: list[RoutineExerciseRead]


class RoutineListResponse(BaseModel):
    """List wrapper for routines."""

    items: list[RoutineSummary]
    total: int


def _sorted_routine_exercises(items: list[RoutineExercise]) -> list[RoutineExercise]:
    return sorted(items, key=lambda re: (SECTION_ORDER.get(re.section, 99), re.sort_order, re.id))


def _section_counts(items: list[RoutineExercise]) -> dict[str, int]:
    counts = {
        WorkoutSection.WARMUP.value: 0,
        WorkoutSection.MAIN.value: 0,
        WorkoutSection.COOLDOWN.value: 0,
    }
    for item in items:
        counts[item.section] = counts.get(item.section, 0) + 1
    return counts


def routine_to_summary(routine: Routine) -> RoutineSummary:
    """Convert an ORM Routine into a RoutineSummary schema."""
    return RoutineSummary(
        id=routine.id,
        name=routine.name,
        description=routine.description,
        scheduled_weekdays=sorted(set(routine.scheduled_weekdays_json)),
        is_archived=routine.is_archived,
        exercise_count=len(routine.exercises),
        section_counts=_section_counts(routine.exercises),
        required_equipment=routine_required_equipment(routine),
        created_at=routine.created_at,
        updated_at=routine.updated_at,
    )


def routine_to_read(routine: Routine) -> RoutineRead:
    """Convert an ORM Routine (with loaded exercises & Exercise) into RoutineRead."""
    ordered = _sorted_routine_exercises(routine.exercises)
    return RoutineRead(
        id=routine.id,
        name=routine.name,
        description=routine.description,
        scheduled_weekdays=sorted(set(routine.scheduled_weekdays_json)),
        is_archived=routine.is_archived,
        exercise_count=len(ordered),
        section_counts=_section_counts(ordered),
        required_equipment=routine_required_equipment(routine),
        created_at=routine.created_at,
        updated_at=routine.updated_at,
        exercises=[
            RoutineExerciseRead(
                id=item.id,
                exercise_id=item.exercise_id,
                exercise=exercise_to_summary(item.exercise),
                section=WorkoutSection(item.section),
                sort_order=item.sort_order,
                target_sets=item.target_sets,
                target_reps=item.target_reps,
                target_duration_seconds=item.target_duration_seconds,
                target_weight_kg=item.target_weight_kg,
                target_rest_seconds=item.target_rest_seconds,
                equipment_override=item.equipment_override,
                notes=item.notes,
            )
            for item in ordered
        ],
    )
