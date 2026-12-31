"""Domain service for workout routine templates."""

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.enums import WorkoutSection
from app.models.exercise import Exercise
from app.models.routine import Routine, RoutineExercise
from app.models.user import User
from app.schemas.routine import RoutineCreate, RoutineExerciseInput, RoutineUpdate
from app.services import equipment as equipment_service


class RoutineNotFoundError(LookupError):
    """Raised when a routine does not exist or is not owned by the current user."""


class RoutineValidationError(ValueError):
    """Raised when a routine payload references missing or inaccessible exercises."""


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
        raise RoutineValidationError(f"Unknown or inaccessible exercise IDs: {missing}")


def _build_routine_exercises(items: list[RoutineExerciseInput]) -> list[RoutineExercise]:
    by_section: dict[str, list[tuple[int, int, RoutineExerciseInput]]] = {
        WorkoutSection.WARMUP.value: [],
        WorkoutSection.MAIN.value: [],
        WorkoutSection.COOLDOWN.value: [],
    }
    for idx, item in enumerate(items):
        sort_key = item.sort_order if item.sort_order is not None else idx
        by_section[item.section.value].append((sort_key, idx, item))

    built: list[RoutineExercise] = []
    for section_key in (
        WorkoutSection.WARMUP.value,
        WorkoutSection.MAIN.value,
        WorkoutSection.COOLDOWN.value,
    ):
        section_items = sorted(by_section[section_key], key=lambda entry: (entry[0], entry[1]))
        for normalized_order, (_sk, _idx, item) in enumerate(section_items):
            built.append(
                RoutineExercise(
                    exercise_id=item.exercise_id,
                    section=section_key,
                    sort_order=normalized_order,
                    target_sets=item.target_sets,
                    target_reps=item.target_reps,
                    target_duration_seconds=item.target_duration_seconds,
                    target_weight_kg=item.target_weight_kg,
                    target_rest_seconds=item.target_rest_seconds,
                    equipment_override=item.equipment_override,
                    notes=item.notes,
                )
            )
    return built


def list_routines(
    db: Session,
    user: User,
    *,
    include_archived: bool = False,
    weekday: int | None = None,
    equipment_profile_id: int | None = None,
) -> list[Routine]:
    """List routines belonging to the user with optional archive, weekday, and profile filters."""
    stmt = (
        select(Routine)
        .options(selectinload(Routine.exercises).selectinload(RoutineExercise.exercise))
        .where(Routine.user_id == user.id)
    )
    if not include_archived:
        stmt = stmt.where(Routine.is_archived.is_(False))

    rows = list(db.scalars(stmt).all())
    if weekday is not None:
        rows = [r for r in rows if weekday in r.scheduled_weekdays_json]

    if equipment_profile_id is not None:
        profile = equipment_service.get_equipment_profile(db, user, equipment_profile_id)
        available = equipment_service.normalize_equipment_set(profile.equipment_json)
        rows = [r for r in rows if equipment_service.routine_matches_equipment(r, available)]

    rows.sort(key=lambda r: (r.is_archived, r.name.casefold()))
    return rows


def get_routine(db: Session, user: User, routine_id: int) -> Routine:
    """Fetch a routine with eager-loaded exercises and exercise summaries."""
    stmt = (
        select(Routine)
        .options(selectinload(Routine.exercises).selectinload(RoutineExercise.exercise))
        .where(Routine.id == routine_id, Routine.user_id == user.id)
    )
    routine = db.scalar(stmt)
    if routine is None:
        raise RoutineNotFoundError(f"Routine {routine_id} not found")
    return routine


def create_routine(db: Session, user: User, payload: RoutineCreate) -> Routine:
    """Create a new routine template with normalized per-section exercise ordering."""
    _validate_visible_exercises(db, user, [item.exercise_id for item in payload.exercises])

    routine = Routine(
        user_id=user.id,
        name=payload.name,
        description=payload.description,
        scheduled_weekdays_json=payload.scheduled_weekdays,
        is_archived=False,
        exercises=_build_routine_exercises(payload.exercises),
    )
    db.add(routine)
    db.commit()
    return get_routine(db, user, routine.id)


def update_routine(
    db: Session,
    user: User,
    routine_id: int,
    payload: RoutineUpdate,
) -> Routine:
    """Partially update a routine template without mutating historical workout sessions."""
    routine = get_routine(db, user, routine_id)

    if "name" in payload.model_fields_set and payload.name is not None:
        routine.name = payload.name
    if "description" in payload.model_fields_set and payload.description is not None:
        routine.description = payload.description
    if "scheduled_weekdays" in payload.model_fields_set and payload.scheduled_weekdays is not None:
        routine.scheduled_weekdays_json = payload.scheduled_weekdays
    if "is_archived" in payload.model_fields_set and payload.is_archived is not None:
        routine.is_archived = payload.is_archived
    if "exercises" in payload.model_fields_set and payload.exercises is not None:
        _validate_visible_exercises(db, user, [item.exercise_id for item in payload.exercises])
        routine.exercises = _build_routine_exercises(payload.exercises)

    db.commit()
    return get_routine(db, user, routine.id)


def duplicate_routine(
    db: Session,
    user: User,
    routine_id: int,
    *,
    new_name: str | None = None,
) -> Routine:
    """Clone an existing routine template as an active (unarchived) copy."""
    source = get_routine(db, user, routine_id)
    cloned_items = [
        RoutineExercise(
            exercise_id=item.exercise_id,
            section=item.section,
            sort_order=item.sort_order,
            target_sets=item.target_sets,
            target_reps=item.target_reps,
            target_duration_seconds=item.target_duration_seconds,
            target_weight_kg=item.target_weight_kg,
            target_rest_seconds=item.target_rest_seconds,
            equipment_override=item.equipment_override,
            notes=item.notes,
        )
        for item in source.exercises
    ]
    copy = Routine(
        user_id=user.id,
        name=new_name or f"{source.name} (Copy)",
        description=source.description,
        scheduled_weekdays_json=list(source.scheduled_weekdays_json),
        is_archived=False,
        exercises=cloned_items,
    )
    db.add(copy)
    db.commit()
    return get_routine(db, user, copy.id)


def delete_routine(db: Session, user: User, routine_id: int) -> None:
    """Delete a routine template (historical sessions keep data via SET NULL)."""
    routine = get_routine(db, user, routine_id)
    db.delete(routine)
    db.commit()
