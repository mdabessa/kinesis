"""Pydantic schemas for importing workout history from Calistree JSON exports."""

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import MeasurementType


class CalistreeSetInput(BaseModel):
    """Raw set object inside a Calistree sessionContent entry."""

    model_config = ConfigDict(extra="ignore")

    id: str | None = None
    reps: int | None = None
    repsOS: int | None = None
    time: float | None = None
    timeOS: float | None = None
    weight: float | None = None
    weightOS: float | None = None
    length: float | None = None
    isEccentric: bool = False
    isSkipped: bool = False
    isActive: bool | None = None
    activeUpdateTime: int | None = None
    skippedUpdateTime: int | None = None


class CalistreeExerciseItemInput(BaseModel):
    """Raw exercise entry inside a Calistree session."""

    model_config = ConfigDict(extra="ignore")

    exerciseName: str = Field(min_length=1)
    notes: str | None = None
    recordedSets: list[CalistreeSetInput] = Field(default_factory=list)


class CalistreeSessionInput(BaseModel):
    """Raw session object inside a Calistree export."""

    model_config = ConfigDict(extra="ignore")

    name: str | None = ""
    notes: str | None = ""
    startingTime: int
    endingTime: int | None = None
    pausedDuration: int | None = 0
    sessionContent: list[CalistreeExerciseItemInput] = Field(default_factory=list)


class CalistreeExportPayload(BaseModel):
    """Top-level Calistree JSON export payload."""

    model_config = ConfigDict(extra="ignore")

    exportDate: int | None = None
    timeStampsFormat: str | None = None
    sessions: list[CalistreeSessionInput] = Field(default_factory=list)


class CalistreeImportRequest(BaseModel):
    """API request payload for previewing or executing a Calistree import."""

    payload: CalistreeExportPayload
    dry_run: bool = True
    skip_empty_exercises: bool = True
    skip_empty_sessions: bool = True
    exercise_mapping: dict[str, str] = Field(default_factory=dict)


class CalistreeMappedExercise(BaseModel):
    """Exercise successfully matched to an existing catalog or custom exercise."""

    source_name: str
    target_slug: str
    target_name: str
    match_reason: str


class CalistreeUnmappedExercise(BaseModel):
    """Exercise not found in catalog (becomes imported_placeholder on apply)."""

    source_name: str
    inferred_measurement_type: MeasurementType
    session_count: int


class CalistreeImportReport(BaseModel):
    """Summary returned from a Calistree dry-run or committed import."""

    dry_run: bool
    sessions_total: int
    sessions_imported: int
    sessions_skipped_duplicate: int
    sessions_skipped_empty: int
    exercises_mapped: int
    placeholders_created: int
    sets_imported: int
    empty_exercise_items_skipped: int
    mapped_exercises: list[CalistreeMappedExercise]
    unmapped_exercises: list[CalistreeUnmappedExercise]
    warnings: list[str]
