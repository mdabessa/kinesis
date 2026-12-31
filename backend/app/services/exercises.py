"""Domain service for exercises, media assets, and progression relations."""

import re
import unicodedata

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.enums import ExerciseOrigin, MeasurementType, RelationType
from app.models.exercise import Exercise, ExerciseMedia, ExerciseRelation
from app.models.user import User
from app.schemas.exercise import (
    ExerciseCreate,
    ExerciseMediaCreate,
    ExerciseRelationCreate,
    ExerciseRelationItem,
    ExerciseRelationsResponse,
    ExerciseUpdate,
    exercise_to_summary,
)
from app.services import equipment as equipment_service


class ExerciseNotFoundError(LookupError):
    """Raised when an exercise, media item, or relation is not found."""


class ExerciseForbiddenError(PermissionError):
    """Raised when mutating an exercise not owned by the current user."""


class ExerciseConflictError(RuntimeError):
    """Raised on duplicate slugs/edges or FK constraint conflicts."""


class ExerciseValidationError(ValueError):
    """Raised on invalid domain operations (e.g., self-loop relations)."""


def slugify(text: str) -> str:
    """Fold Unicode text to a lowercase ASCII kebab-case slug."""
    normalized = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    return slug or "exercise"


def _visible_to_user_filter(user: User):  # type: ignore[no-untyped-def]
    return or_(Exercise.owner_user_id.is_(None), Exercise.owner_user_id == user.id)


def _generate_unique_slug(db: Session, name: str) -> str:
    base = slugify(name)
    candidate = base
    suffix = 2
    while db.scalar(select(Exercise.id).where(Exercise.slug == candidate)) is not None:
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


def list_exercises(
    db: Session,
    user: User,
    *,
    q: str | None = None,
    movement_family: str | None = None,
    equipment: str | None = None,
    equipment_profile_id: int | None = None,
    origin: ExerciseOrigin | None = None,
    measurement_type: MeasurementType | None = None,
    min_difficulty: int | None = None,
    max_difficulty: int | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[Exercise], int]:
    """List visible exercises matching optional filters and search query."""
    stmt = select(Exercise).where(_visible_to_user_filter(user))

    if movement_family:
        stmt = stmt.where(func.lower(Exercise.movement_family) == movement_family.strip().lower())
    if origin is not None:
        stmt = stmt.where(Exercise.origin == origin.value)
    if measurement_type is not None:
        stmt = stmt.where(Exercise.measurement_type == measurement_type.value)
    if min_difficulty is not None:
        stmt = stmt.where(Exercise.difficulty >= min_difficulty)
    if max_difficulty is not None:
        stmt = stmt.where(Exercise.difficulty <= max_difficulty)

    rows = list(db.scalars(stmt).all())

    if q and q.strip():
        needle = q.strip().casefold()
        rows = [
            ex
            for ex in rows
            if needle in ex.name.casefold()
            or needle in ex.slug.casefold()
            or any(needle in alias.casefold() for alias in ex.aliases_json)
        ]

    if equipment and equipment.strip():
        eq_target = equipment.strip().casefold()
        rows = [
            ex
            for ex in rows
            if any(item.casefold() == eq_target for item in ex.default_equipment_json)
        ]

    if equipment_profile_id is not None:
        profile = equipment_service.get_equipment_profile(db, user, equipment_profile_id)
        available = equipment_service.normalize_equipment_set(profile.equipment_json)
        rows = [
            ex
            for ex in rows
            if equipment_service.exercise_matches_equipment(ex.default_equipment_json, available)
        ]

    rows.sort(
        key=lambda ex: ((ex.movement_family or "").casefold(), ex.difficulty, ex.name.casefold())
    )
    total = len(rows)
    return rows[offset : offset + limit], total


def get_exercise(db: Session, user: User, exercise_id: int) -> Exercise:
    """Fetch a visible exercise by ID with media eagerly loaded."""
    stmt = (
        select(Exercise)
        .options(selectinload(Exercise.media))
        .where(Exercise.id == exercise_id, _visible_to_user_filter(user))
    )
    exercise = db.scalar(stmt)
    if exercise is None:
        raise ExerciseNotFoundError(f"Exercise {exercise_id} not found")
    return exercise


def create_custom_exercise(db: Session, user: User, payload: ExerciseCreate) -> Exercise:
    """Create a user-custom exercise (and optional media rows)."""
    if payload.slug is not None:
        existing = db.scalar(select(Exercise.id).where(Exercise.slug == payload.slug))
        if existing is not None:
            raise ExerciseConflictError(f"Exercise slug '{payload.slug}' already exists")
        slug = payload.slug
    else:
        slug = _generate_unique_slug(db, payload.name)

    exercise = Exercise(
        slug=slug,
        name=payload.name.strip(),
        aliases_json=payload.aliases,
        movement_family=payload.movement_family,
        description=payload.description,
        form_cues_json=payload.form_cues,
        measurement_type=payload.measurement_type.value,
        default_equipment_json=payload.default_equipment,
        primary_muscles_json=payload.primary_muscles,
        secondary_muscles_json=payload.secondary_muscles,
        joints_json=payload.joints,
        difficulty=payload.difficulty,
        mastery_criteria_json=payload.mastery_criteria,
        origin=ExerciseOrigin.USER_CUSTOM.value,
        owner_user_id=user.id,
    )
    for item in payload.media:
        exercise.media.append(
            ExerciseMedia(
                media_type=item.media_type.value,
                url_or_path=item.url_or_path,
                license=item.license,
                attribution=item.attribution,
                publishable=item.publishable,
                sort_order=item.sort_order,
            )
        )
    db.add(exercise)
    db.commit()
    return get_exercise(db, user, exercise.id)


def update_exercise(
    db: Session,
    user: User,
    exercise_id: int,
    payload: ExerciseUpdate,
) -> Exercise:
    """Update a user-owned exercise."""
    exercise = get_exercise(db, user, exercise_id)
    if exercise.owner_user_id != user.id:
        raise ExerciseForbiddenError("Cannot modify a system exercise")

    field_map = {
        "name": "name",
        "aliases": "aliases_json",
        "movement_family": "movement_family",
        "description": "description",
        "form_cues": "form_cues_json",
        "measurement_type": "measurement_type",
        "default_equipment": "default_equipment_json",
        "primary_muscles": "primary_muscles_json",
        "secondary_muscles": "secondary_muscles_json",
        "joints": "joints_json",
        "difficulty": "difficulty",
        "mastery_criteria": "mastery_criteria_json",
    }
    for api_field, orm_field in field_map.items():
        if api_field not in payload.model_fields_set:
            continue
        value = getattr(payload, api_field)
        if api_field == "measurement_type" and isinstance(value, MeasurementType):
            value = value.value
        elif api_field == "name" and isinstance(value, str):
            value = value.strip()
        setattr(exercise, orm_field, value)

    db.commit()
    return get_exercise(db, user, exercise.id)


def delete_exercise(db: Session, user: User, exercise_id: int) -> None:
    """Delete a user-owned exercise if not referenced by routines or sessions."""
    exercise = get_exercise(db, user, exercise_id)
    if exercise.owner_user_id != user.id:
        raise ExerciseForbiddenError("Cannot delete a system exercise")

    db.delete(exercise)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ExerciseConflictError(
            "Exercise is referenced by existing routines or sessions"
        ) from exc


def add_exercise_media(
    db: Session,
    user: User,
    exercise_id: int,
    payload: ExerciseMediaCreate,
) -> ExerciseMedia:
    """Attach a media asset or personal reference link to a visible exercise."""
    get_exercise(db, user, exercise_id)
    media = ExerciseMedia(
        exercise_id=exercise_id,
        media_type=payload.media_type.value,
        url_or_path=payload.url_or_path,
        license=payload.license,
        attribution=payload.attribution,
        publishable=payload.publishable,
        sort_order=payload.sort_order,
    )
    db.add(media)
    db.commit()
    db.refresh(media)
    return media


def delete_exercise_media(db: Session, user: User, exercise_id: int, media_id: int) -> None:
    """Remove a media item attached to a visible exercise."""
    get_exercise(db, user, exercise_id)
    media = db.scalar(
        select(ExerciseMedia).where(
            ExerciseMedia.id == media_id,
            ExerciseMedia.exercise_id == exercise_id,
        )
    )
    if media is None:
        raise ExerciseNotFoundError(f"Media {media_id} not found for exercise {exercise_id}")
    db.delete(media)
    db.commit()


def get_exercise_relations(
    db: Session,
    user: User,
    exercise_id: int,
) -> ExerciseRelationsResponse:
    """Return ordered regressions, progressions, variations, and prerequisites."""
    get_exercise(db, user, exercise_id)

    outgoing = db.scalars(
        select(ExerciseRelation)
        .options(selectinload(ExerciseRelation.to_exercise))
        .where(ExerciseRelation.from_exercise_id == exercise_id)
    ).all()
    incoming = db.scalars(
        select(ExerciseRelation)
        .options(selectinload(ExerciseRelation.from_exercise))
        .where(ExerciseRelation.to_exercise_id == exercise_id)
    ).all()

    def _is_visible(ex: Exercise) -> bool:
        return ex.owner_user_id is None or ex.owner_user_id == user.id

    progressions: list[ExerciseRelationItem] = []
    regressions: list[ExerciseRelationItem] = []
    variations_by_ex_id: dict[int, ExerciseRelationItem] = {}
    prerequisites: list[ExerciseRelationItem] = []

    for rel in outgoing:
        target = rel.to_exercise
        if not _is_visible(target):
            continue
        item = ExerciseRelationItem(
            id=rel.id,
            relation_type=RelationType(rel.relation_type),
            exercise=exercise_to_summary(target),
        )
        if rel.relation_type == RelationType.PROGRESSION.value:
            progressions.append(item)
        elif rel.relation_type == RelationType.REGRESSION.value:
            regressions.append(item)
        elif rel.relation_type == RelationType.VARIATION.value:
            variations_by_ex_id[target.id] = item

    for rel in incoming:
        source = rel.from_exercise
        if not _is_visible(source):
            continue
        item = ExerciseRelationItem(
            id=rel.id,
            relation_type=RelationType(rel.relation_type),
            exercise=exercise_to_summary(source),
        )
        if rel.relation_type == RelationType.VARIATION.value:
            variations_by_ex_id.setdefault(source.id, item)
        elif rel.relation_type == RelationType.PREREQUISITE.value:
            prerequisites.append(item)

    progressions.sort(key=lambda i: (i.exercise.difficulty, i.exercise.name.casefold()))
    regressions.sort(key=lambda i: (-i.exercise.difficulty, i.exercise.name.casefold()))
    variations = sorted(
        variations_by_ex_id.values(),
        key=lambda i: (i.exercise.difficulty, i.exercise.name.casefold()),
    )
    prerequisites.sort(key=lambda i: (i.exercise.difficulty, i.exercise.name.casefold()))

    return ExerciseRelationsResponse(
        exercise_id=exercise_id,
        regressions=regressions,
        progressions=progressions,
        variations=variations,
        prerequisites=prerequisites,
    )


def create_exercise_relation(
    db: Session,
    user: User,
    from_exercise_id: int,
    payload: ExerciseRelationCreate,
) -> ExerciseRelationItem:
    """Create a directed exercise edge (and inverse regression for progressions)."""
    get_exercise(db, user, from_exercise_id)
    target = get_exercise(db, user, payload.to_exercise_id)

    if from_exercise_id == payload.to_exercise_id:
        raise ExerciseValidationError("An exercise cannot relate to itself")

    existing = db.scalar(
        select(ExerciseRelation.id).where(
            ExerciseRelation.from_exercise_id == from_exercise_id,
            ExerciseRelation.to_exercise_id == payload.to_exercise_id,
            ExerciseRelation.relation_type == payload.relation_type.value,
        )
    )
    if existing is not None:
        raise ExerciseConflictError("Relation already exists")

    edge = ExerciseRelation(
        from_exercise_id=from_exercise_id,
        to_exercise_id=payload.to_exercise_id,
        relation_type=payload.relation_type.value,
    )
    db.add(edge)

    if payload.relation_type == RelationType.PROGRESSION:
        inverse_exists = db.scalar(
            select(ExerciseRelation.id).where(
                ExerciseRelation.from_exercise_id == payload.to_exercise_id,
                ExerciseRelation.to_exercise_id == from_exercise_id,
                ExerciseRelation.relation_type == RelationType.REGRESSION.value,
            )
        )
        if inverse_exists is None:
            db.add(
                ExerciseRelation(
                    from_exercise_id=payload.to_exercise_id,
                    to_exercise_id=from_exercise_id,
                    relation_type=RelationType.REGRESSION.value,
                )
            )

    db.commit()
    db.refresh(edge)
    return ExerciseRelationItem(
        id=edge.id,
        relation_type=RelationType(edge.relation_type),
        exercise=exercise_to_summary(target),
    )


def delete_exercise_relation(
    db: Session,
    user: User,
    from_exercise_id: int,
    relation_id: int,
) -> None:
    """Delete a directed relation originating from the specified exercise."""
    get_exercise(db, user, from_exercise_id)
    edge = db.scalar(
        select(ExerciseRelation).where(
            ExerciseRelation.id == relation_id,
            ExerciseRelation.from_exercise_id == from_exercise_id,
        )
    )
    if edge is None:
        raise ExerciseNotFoundError(
            f"Relation {relation_id} not found for exercise {from_exercise_id}"
        )
    db.delete(edge)
    db.commit()
