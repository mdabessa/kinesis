"""Pydantic schemas for exercises, media assets, and progression relations."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import ExerciseOrigin, MeasurementType, MediaType, RelationType
from app.models.exercise import Exercise, ExerciseMedia


class ExerciseMediaCreate(BaseModel):
    """Payload to attach a media asset or personal reference link to an exercise."""

    media_type: MediaType
    url_or_path: str = Field(min_length=1, max_length=500)
    license: str = Field(default="", max_length=120)
    attribution: str = Field(default="", max_length=255)
    publishable: bool = False
    sort_order: int = 0


class ExerciseMediaRead(ExerciseMediaCreate):
    """Serialized media asset row."""

    model_config = ConfigDict(from_attributes=True)

    id: int


class ExerciseCreate(BaseModel):
    """Payload to create a user-custom exercise."""

    name: str = Field(min_length=1, max_length=200)
    slug: str | None = Field(
        default=None,
        pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
        min_length=1,
        max_length=160,
    )
    aliases: list[str] = Field(default_factory=list)
    movement_family: str | None = Field(default=None, max_length=80)
    description: str = ""
    form_cues: list[str] = Field(default_factory=list)
    measurement_type: MeasurementType = MeasurementType.REPS
    default_equipment: list[str] = Field(default_factory=list)
    primary_muscles: list[str] = Field(default_factory=list)
    secondary_muscles: list[str] = Field(default_factory=list)
    joints: list[str] = Field(default_factory=list)
    difficulty: int = Field(default=3, ge=1, le=10)
    mastery_criteria: dict[str, int] | None = None
    media: list[ExerciseMediaCreate] = Field(default_factory=list)


class ExerciseUpdate(BaseModel):
    """Partial update payload for a user-owned exercise."""

    name: str | None = Field(default=None, min_length=1, max_length=200)
    aliases: list[str] | None = None
    movement_family: str | None = Field(default=None, max_length=80)
    description: str | None = None
    form_cues: list[str] | None = None
    measurement_type: MeasurementType | None = None
    default_equipment: list[str] | None = None
    primary_muscles: list[str] | None = None
    secondary_muscles: list[str] | None = None
    joints: list[str] | None = None
    difficulty: int | None = Field(default=None, ge=1, le=10)
    mastery_criteria: dict[str, int] | None = None


class ExerciseSummary(BaseModel):
    """Compact exercise representation for lists and relation links."""

    id: int
    slug: str
    name: str
    aliases: list[str]
    movement_family: str | None
    measurement_type: MeasurementType
    default_equipment: list[str]
    difficulty: int
    origin: ExerciseOrigin
    owner_user_id: int | None


class ExerciseRead(ExerciseSummary):
    """Detailed exercise representation including cues, muscles, and media."""

    description: str
    form_cues: list[str]
    primary_muscles: list[str]
    secondary_muscles: list[str]
    joints: list[str]
    mastery_criteria: dict[str, int] | None
    media: list[ExerciseMediaRead]
    created_at: datetime
    updated_at: datetime


class ExerciseListResponse(BaseModel):
    """Paginated list of exercises."""

    items: list[ExerciseSummary]
    total: int
    limit: int
    offset: int


class ExerciseRelationCreate(BaseModel):
    """Payload to link an exercise to another exercise."""

    to_exercise_id: int
    relation_type: RelationType


class ExerciseRelationItem(BaseModel):
    """Single directed relation link pointing at a related exercise summary."""

    id: int
    relation_type: RelationType
    exercise: ExerciseSummary


class ExerciseRelationsResponse(BaseModel):
    """Grouped progression/regression/variation/prerequisite links for an exercise."""

    exercise_id: int
    regressions: list[ExerciseRelationItem]
    progressions: list[ExerciseRelationItem]
    variations: list[ExerciseRelationItem]
    prerequisites: list[ExerciseRelationItem]


class ExerciseMergeRequest(BaseModel):
    """Payload to merge an imported_placeholder exercise into a canonical target."""

    target_exercise_id: int
    add_alias: bool = True
    dry_run: bool = False


class ExerciseMergeReport(BaseModel):
    """Preview or commit summary for merging a placeholder exercise."""

    dry_run: bool
    source_exercise: ExerciseSummary
    target_exercise: ExerciseSummary
    relinked_session_exercises: int
    relinked_routine_exercises: int
    moved_media: int
    relinked_relations: int
    dropped_duplicate_relations: int
    aliases_added: list[str]
    deleted_source: bool


def exercise_to_summary(ex: Exercise) -> ExerciseSummary:
    """Convert an ORM Exercise into an ExerciseSummary schema."""
    return ExerciseSummary(
        id=ex.id,
        slug=ex.slug,
        name=ex.name,
        aliases=list(ex.aliases_json),
        movement_family=ex.movement_family,
        measurement_type=MeasurementType(ex.measurement_type),
        default_equipment=list(ex.default_equipment_json),
        difficulty=ex.difficulty,
        origin=ExerciseOrigin(ex.origin),
        owner_user_id=ex.owner_user_id,
    )


def media_to_read(media: ExerciseMedia) -> ExerciseMediaRead:
    """Convert an ORM ExerciseMedia row into an ExerciseMediaRead schema."""
    return ExerciseMediaRead(
        id=media.id,
        media_type=MediaType(media.media_type),
        url_or_path=media.url_or_path,
        license=media.license,
        attribution=media.attribution,
        publishable=media.publishable,
        sort_order=media.sort_order,
    )


def exercise_to_read(ex: Exercise) -> ExerciseRead:
    """Convert an ORM Exercise (with loaded media) into an ExerciseRead schema."""
    return ExerciseRead(
        id=ex.id,
        slug=ex.slug,
        name=ex.name,
        aliases=list(ex.aliases_json),
        movement_family=ex.movement_family,
        measurement_type=MeasurementType(ex.measurement_type),
        default_equipment=list(ex.default_equipment_json),
        difficulty=ex.difficulty,
        origin=ExerciseOrigin(ex.origin),
        owner_user_id=ex.owner_user_id,
        description=ex.description,
        form_cues=list(ex.form_cues_json),
        primary_muscles=list(ex.primary_muscles_json),
        secondary_muscles=list(ex.secondary_muscles_json),
        joints=list(ex.joints_json),
        mastery_criteria=dict(ex.mastery_criteria_json) if ex.mastery_criteria_json else None,
        media=[media_to_read(m) for m in ex.media],
        created_at=ex.created_at,
        updated_at=ex.updated_at,
    )
