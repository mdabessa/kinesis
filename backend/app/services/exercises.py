"""Domain service for exercises, media assets, and progression relations."""

import re
import unicodedata

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.enums import ExerciseOrigin, MeasurementType, MediaType, RelationType
from app.models.exercise import Exercise, ExerciseMedia, ExerciseRelation
from app.models.routine import RoutineExercise
from app.models.user import User
from app.models.workout import SessionExercise
from app.schemas.exercise import (
    ExerciseCreate,
    ExerciseMediaCreate,
    ExerciseMergeReport,
    ExerciseMergeRequest,
    ExerciseRelationCreate,
    ExerciseRelationItem,
    ExerciseRelationsResponse,
    ExerciseUpdate,
    MediaAttributionItem,
    MediaAttributionsResponse,
    exercise_to_summary,
    is_media_publishable,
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


def create_custom_exercise(
    db: Session,
    user: User,
    payload: ExerciseCreate,
    *,
    public_mode: bool = False,
) -> Exercise:
    """Create a user-custom exercise (and optional media rows)."""
    if public_mode and any(
        not item.publishable or item.media_type == MediaType.YOUTUBE_REF
        for item in payload.media
    ):
        raise ExerciseForbiddenError("Non-publishable personal media is disabled in public mode")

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
    *,
    public_mode: bool = False,
    multi_user: bool = False,
) -> ExerciseMedia:
    """Attach a media asset or personal reference link to a visible exercise."""
    exercise = get_exercise(db, user, exercise_id)
    if (public_mode or multi_user) and exercise.owner_user_id != user.id:
        raise ExerciseForbiddenError(
            "Cannot modify media on system exercises in public or multi-user mode"
        )
    if public_mode and (not payload.publishable or payload.media_type == MediaType.YOUTUBE_REF):
        raise ExerciseForbiddenError(
            "Non-publishable personal media is disabled in public mode"
        )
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


def delete_exercise_media(
    db: Session,
    user: User,
    exercise_id: int,
    media_id: int,
    *,
    public_mode: bool = False,
    multi_user: bool = False,
) -> None:
    """Remove a media item attached to a visible exercise."""
    exercise = get_exercise(db, user, exercise_id)
    if (public_mode or multi_user) and exercise.owner_user_id != user.id:
        raise ExerciseForbiddenError(
            "Cannot modify media on system exercises in public or multi-user mode"
        )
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


def list_media_attributions(
    db: Session,
    user: User,
    *,
    public_mode: bool = False,
) -> MediaAttributionsResponse:
    """Aggregate license and attribution credits for all visible publishable media."""
    exercises = list(
        db.scalars(
            select(Exercise)
            .options(selectinload(Exercise.media))
            .where(_visible_to_user_filter(user))
        ).all()
    )
    groups: dict[tuple[str, str], tuple[set[MediaType], int, set[int]]] = {}
    total_assets = 0

    for ex in exercises:
        for media in ex.media:
            if not is_media_publishable(media):
                continue
            key = (media.license.strip(), media.attribution.strip())
            media_types, count, exercise_ids = groups.get(key, (set(), 0, set()))
            media_types.add(MediaType(media.media_type))
            exercise_ids.add(ex.id)
            groups[key] = (media_types, count + 1, exercise_ids)
            total_assets += 1

    items = [
        MediaAttributionItem(
            license=license_name,
            attribution=attribution,
            media_types=sorted(media_types, key=lambda mt: mt.value),
            asset_count=count,
            exercise_count=len(exercise_ids),
        )
        for (license_name, attribution), (media_types, count, exercise_ids) in groups.items()
    ]
    items.sort(
        key=lambda item: (
            -item.asset_count,
            item.license.casefold(),
            item.attribution.casefold(),
        )
    )

    return MediaAttributionsResponse(
        public_mode=public_mode,
        total_publishable_assets=total_assets,
        items=items,
    )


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
    *,
    multi_user: bool = False,
) -> ExerciseRelationItem:
    """Create a directed exercise edge (and inverse regression for progressions)."""
    source = get_exercise(db, user, from_exercise_id)
    if multi_user and source.owner_user_id != user.id:
        raise ExerciseForbiddenError(
            "Cannot modify relations on system exercises in multi-user mode"
        )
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
    *,
    multi_user: bool = False,
) -> None:
    """Delete a directed relation originating from the specified exercise."""
    source = get_exercise(db, user, from_exercise_id)
    if multi_user and source.owner_user_id != user.id:
        raise ExerciseForbiddenError(
            "Cannot modify relations on system exercises in multi-user mode"
        )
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


def merge_placeholder_exercise(
    db: Session,
    user: User,
    source_exercise_id: int,
    payload: ExerciseMergeRequest,
) -> ExerciseMergeReport:
    """Merge an imported_placeholder exercise into a canonical exercise cleanly."""
    source = get_exercise(db, user, source_exercise_id)
    if source.owner_user_id != user.id:
        raise ExerciseForbiddenError("Cannot merge an exercise not owned by the current user")
    if source.origin != ExerciseOrigin.IMPORTED_PLACEHOLDER.value:
        raise ExerciseValidationError("Only imported_placeholder exercises can be merged")
    if payload.target_exercise_id == source.id:
        raise ExerciseValidationError("Cannot merge an exercise into itself")

    target = get_exercise(db, user, payload.target_exercise_id)
    if target.origin == ExerciseOrigin.IMPORTED_PLACEHOLDER.value:
        raise ExerciseValidationError(
            "Target exercise must be a canonical system or custom exercise, not another placeholder"
        )

    session_rows = list(
        db.scalars(
            select(SessionExercise).where(SessionExercise.exercise_id == source.id)
        ).all()
    )
    routine_rows = list(
        db.scalars(
            select(RoutineExercise).where(RoutineExercise.exercise_id == source.id)
        ).all()
    )
    source_media_rows = list(
        db.scalars(
            select(ExerciseMedia).where(ExerciseMedia.exercise_id == source.id)
        ).all()
    )
    existing_target_media = {(m.media_type, m.url_or_path) for m in target.media}
    media_to_move: list[ExerciseMedia] = []
    media_to_drop: list[ExerciseMedia] = []
    seen_media = set(existing_target_media)
    for item in source_media_rows:
        key = (item.media_type, item.url_or_path)
        if key in seen_media:
            media_to_drop.append(item)
        else:
            seen_media.add(key)
            media_to_move.append(item)

    source_relations = list(
        db.scalars(
            select(ExerciseRelation).where(
                or_(
                    ExerciseRelation.from_exercise_id == source.id,
                    ExerciseRelation.to_exercise_id == source.id,
                )
            )
        ).all()
    )
    target_relations = list(
        db.scalars(
            select(ExerciseRelation).where(
                or_(
                    ExerciseRelation.from_exercise_id == target.id,
                    ExerciseRelation.to_exercise_id == target.id,
                )
            )
        ).all()
    )
    seen_edges: set[tuple[int, int, str]] = {
        (r.from_exercise_id, r.to_exercise_id, r.relation_type) for r in target_relations
    }
    relations_to_relink: list[tuple[ExerciseRelation, int, int]] = []
    relations_to_drop: list[ExerciseRelation] = []
    for rel in source_relations:
        new_from = target.id if rel.from_exercise_id == source.id else rel.from_exercise_id
        new_to = target.id if rel.to_exercise_id == source.id else rel.to_exercise_id
        edge_key = (new_from, new_to, rel.relation_type)
        if new_from == new_to or edge_key in seen_edges:
            relations_to_drop.append(rel)
        else:
            seen_edges.add(edge_key)
            relations_to_relink.append((rel, new_from, new_to))

    aliases_added: list[str] = []
    if payload.add_alias:
        existing_names = {
            target.name.casefold(),
            *(alias.casefold() for alias in target.aliases_json),
        }
        for candidate in (source.name, *source.aliases_json):
            cleaned = candidate.strip()
            if not cleaned:
                continue
            folded = cleaned.casefold()
            if folded not in existing_names:
                existing_names.add(folded)
                aliases_added.append(cleaned)

    source_summary = exercise_to_summary(source)

    if payload.dry_run:
        return ExerciseMergeReport(
            dry_run=True,
            source_exercise=source_summary,
            target_exercise=exercise_to_summary(target),
            relinked_session_exercises=len(session_rows),
            relinked_routine_exercises=len(routine_rows),
            moved_media=len(media_to_move),
            relinked_relations=len(relations_to_relink),
            dropped_duplicate_relations=len(relations_to_drop),
            aliases_added=aliases_added,
            deleted_source=False,
        )

    # Re-link/drop child rows and flush BEFORE deleting source so ORM delete-orphan
    # cascades never delete media or relations that were just moved to target.
    for se in session_rows:
        se.exercise_id = target.id
    for re_row in routine_rows:
        re_row.exercise_id = target.id
    for media_item in media_to_move:
        media_item.exercise_id = target.id
    for media_dup in media_to_drop:
        db.delete(media_dup)
    for rel_drop in relations_to_drop:
        db.delete(rel_drop)
    db.flush()

    for rel, new_from, new_to in relations_to_relink:
        rel.from_exercise_id = new_from
        rel.to_exercise_id = new_to
    db.flush()

    if aliases_added:
        target.aliases_json = [*target.aliases_json, *aliases_added]

    db.expire(source, ["media", "outgoing_relations", "incoming_relations"])
    db.delete(source)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ExerciseConflictError(
            "Failed to merge placeholder due to a constraint conflict"
        ) from exc

    db.refresh(target)
    return ExerciseMergeReport(
        dry_run=False,
        source_exercise=source_summary,
        target_exercise=exercise_to_summary(target),
        relinked_session_exercises=len(session_rows),
        relinked_routine_exercises=len(routine_rows),
        moved_media=len(media_to_move),
        relinked_relations=len(relations_to_relink),
        dropped_duplicate_relations=len(relations_to_drop),
        aliases_added=aliases_added,
        deleted_source=True,
    )
