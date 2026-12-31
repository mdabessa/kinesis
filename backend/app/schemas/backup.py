"""Pydantic schemas for schema-versioned full JSON backup export and restore."""

from datetime import datetime

from pydantic import BaseModel, Field

from app.models.enums import (
    ExerciseOrigin,
    MeasurementType,
    MediaType,
    RelationType,
    WorkoutSection,
)

BACKUP_SCHEMA_VERSION = 1


class BackupEquipmentProfile(BaseModel):
    """Portable equipment profile snapshot."""

    name: str
    equipment: list[str] = Field(default_factory=list)
    is_default: bool = False


class BackupMedia(BaseModel):
    """Portable exercise media snapshot."""

    media_type: MediaType
    url_or_path: str
    license: str = ""
    attribution: str = ""
    publishable: bool = False
    sort_order: int = 0


class BackupExercise(BaseModel):
    """Portable custom, placeholder, or media-annotated exercise snapshot."""

    slug: str
    name: str
    aliases: list[str] = Field(default_factory=list)
    movement_family: str | None = None
    description: str = ""
    form_cues: list[str] = Field(default_factory=list)
    measurement_type: MeasurementType = MeasurementType.REPS
    default_equipment: list[str] = Field(default_factory=list)
    primary_muscles: list[str] = Field(default_factory=list)
    secondary_muscles: list[str] = Field(default_factory=list)
    joints: list[str] = Field(default_factory=list)
    difficulty: int = Field(default=3, ge=1, le=10)
    mastery_criteria: dict[str, int] | None = None
    origin: ExerciseOrigin = ExerciseOrigin.USER_CUSTOM
    media: list[BackupMedia] = Field(default_factory=list)


class BackupRelation(BaseModel):
    """Portable directed exercise relation using exercise slugs."""

    from_slug: str
    to_slug: str
    relation_type: RelationType


class BackupRoutineExercise(BaseModel):
    """Portable planned exercise row inside a routine."""

    exercise_slug: str
    section: WorkoutSection = WorkoutSection.MAIN
    sort_order: int = 0
    target_sets: int = 3
    target_reps: int | None = None
    target_duration_seconds: int | None = None
    target_weight_kg: float | None = None
    target_rest_seconds: int | None = None
    equipment_override: str | None = None
    notes: str = ""


class BackupRoutine(BaseModel):
    """Portable workout routine snapshot."""

    name: str
    description: str = ""
    scheduled_weekdays: list[int] = Field(default_factory=list)
    is_archived: bool = False
    exercises: list[BackupRoutineExercise] = Field(default_factory=list)


class BackupSessionSet(BaseModel):
    """Portable workout set snapshot."""

    set_order: int = 1
    reps: int | None = None
    reps_other_side: int | None = None
    duration_seconds: float | None = None
    duration_other_side: float | None = None
    weight_kg: float | None = None
    weight_other_side: float | None = None
    length_m: float | None = None
    band_assistance: str | None = None
    tempo: str | None = None
    rpe: float | None = None
    is_eccentric: bool = False
    is_skipped: bool = False
    completed_at: datetime | None = None


class BackupSessionExercise(BaseModel):
    """Portable session exercise entry referencing exercise by slug."""

    exercise_slug: str
    section: WorkoutSection = WorkoutSection.MAIN
    sort_order: int = 0
    notes: str = ""
    sets: list[BackupSessionSet] = Field(default_factory=list)


class BackupSession(BaseModel):
    """Portable workout session snapshot."""

    routine_name: str | None = None
    name: str = ""
    started_at: datetime
    ended_at: datetime | None = None
    paused_duration_seconds: int = 0
    notes: str = ""
    external_source: str | None = None
    external_id: str | None = None
    exercises: list[BackupSessionExercise] = Field(default_factory=list)


class KinesisBackupPayload(BaseModel):
    """Top-level schema-versioned Kinesis JSON backup document."""

    schema_version: int = BACKUP_SCHEMA_VERSION
    app: str = "Kinesis"
    exported_at: datetime
    equipment_profiles: list[BackupEquipmentProfile] = Field(default_factory=list)
    exercises: list[BackupExercise] = Field(default_factory=list)
    relations: list[BackupRelation] = Field(default_factory=list)
    routines: list[BackupRoutine] = Field(default_factory=list)
    sessions: list[BackupSession] = Field(default_factory=list)


class KinesisBackupImportRequest(BaseModel):
    """Request body for restoring a Kinesis JSON backup."""

    payload: KinesisBackupPayload
    dry_run: bool = False


class KinesisBackupImportReport(BaseModel):
    """Summary returned after previewing or applying a backup restore."""

    dry_run: bool
    schema_version: int
    equipment_profiles_created: int
    equipment_profiles_skipped: int
    exercises_created: int
    exercises_skipped: int
    media_created: int
    media_skipped: int
    relations_created: int
    relations_skipped: int
    routines_created: int
    routines_skipped: int
    sessions_created: int
    sessions_skipped: int
    sets_created: int
    warnings: list[str]
