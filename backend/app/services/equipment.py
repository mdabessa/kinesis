"""Domain service for equipment profiles and equipment matching."""

from collections.abc import Iterable, Sequence
from collections.abc import Set as AbstractSet

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.equipment import EquipmentProfile
from app.models.routine import Routine
from app.models.user import User
from app.schemas.equipment import EquipmentProfileCreate, EquipmentProfileUpdate


class EquipmentProfileNotFoundError(LookupError):
    """Raised when an equipment profile does not exist or is not owned by the user."""


class EquipmentProfileConflictError(RuntimeError):
    """Raised when creating/renaming an equipment profile with a duplicate name."""


def normalize_equipment_set(equipment: Iterable[str]) -> set[str]:
    """Normalize equipment identifiers to a lowercase, stripped set."""
    return {item.strip().lower() for item in equipment if item.strip()}


def exercise_matches_equipment(
    default_equipment: Sequence[str],
    available_equipment: AbstractSet[str],
) -> bool:
    """Return True when every required equipment item is available in the profile."""
    required = normalize_equipment_set(default_equipment)
    return required.issubset(available_equipment)


def routine_required_equipment(routine: Routine) -> list[str]:
    """Return sorted unique equipment codes required by all exercises in a routine."""
    required: set[str] = set()
    for item in routine.exercises:
        if item.equipment_override and item.equipment_override.strip():
            required.add(item.equipment_override.strip().lower())
        else:
            required.update(normalize_equipment_set(item.exercise.default_equipment_json))
    return sorted(required)


def routine_matches_equipment(
    routine: Routine,
    available_equipment: AbstractSet[str],
) -> bool:
    """Return True when the routine's effective required equipment fits the profile."""
    return exercise_matches_equipment(routine_required_equipment(routine), available_equipment)


def list_equipment_profiles(db: Session, user: User) -> list[EquipmentProfile]:
    """List equipment profiles belonging to the user (default first, then by name)."""
    stmt = select(EquipmentProfile).where(EquipmentProfile.user_id == user.id)
    rows = list(db.scalars(stmt).all())
    rows.sort(key=lambda p: (not p.is_default, p.name.casefold()))
    return rows


def get_equipment_profile(db: Session, user: User, profile_id: int) -> EquipmentProfile:
    """Fetch a single equipment profile owned by the user."""
    stmt = select(EquipmentProfile).where(
        EquipmentProfile.id == profile_id,
        EquipmentProfile.user_id == user.id,
    )
    profile = db.scalar(stmt)
    if profile is None:
        raise EquipmentProfileNotFoundError(f"Equipment profile {profile_id} not found")
    return profile


def _clear_other_defaults(
    db: Session,
    user: User,
    *,
    exclude_id: int | None = None,
) -> None:
    stmt = select(EquipmentProfile).where(
        EquipmentProfile.user_id == user.id,
        EquipmentProfile.is_default.is_(True),
    )
    if exclude_id is not None:
        stmt = stmt.where(EquipmentProfile.id != exclude_id)
    for existing in db.scalars(stmt).all():
        existing.is_default = False


def _ensure_unique_name(
    db: Session,
    user: User,
    name: str,
    *,
    exclude_id: int | None = None,
) -> None:
    stmt = select(EquipmentProfile.id).where(
        EquipmentProfile.user_id == user.id,
        func.lower(EquipmentProfile.name) == name.lower(),
    )
    if exclude_id is not None:
        stmt = stmt.where(EquipmentProfile.id != exclude_id)
    if db.scalar(stmt) is not None:
        raise EquipmentProfileConflictError(f"Equipment profile '{name}' already exists")


def create_equipment_profile(
    db: Session,
    user: User,
    payload: EquipmentProfileCreate,
) -> EquipmentProfile:
    """Create an equipment profile, ensuring at most one default per user."""
    _ensure_unique_name(db, user, payload.name)
    if payload.is_default:
        _clear_other_defaults(db, user)

    profile = EquipmentProfile(
        user_id=user.id,
        name=payload.name,
        equipment_json=list(payload.equipment),
        is_default=payload.is_default,
    )
    db.add(profile)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise EquipmentProfileConflictError(
            f"Equipment profile '{payload.name}' already exists"
        ) from exc
    db.refresh(profile)
    return profile


def update_equipment_profile(
    db: Session,
    user: User,
    profile_id: int,
    payload: EquipmentProfileUpdate,
) -> EquipmentProfile:
    """Partially update an equipment profile, keeping default exclusivity."""
    profile = get_equipment_profile(db, user, profile_id)

    if "name" in payload.model_fields_set and payload.name is not None:
        _ensure_unique_name(db, user, payload.name, exclude_id=profile.id)
        profile.name = payload.name
    if "equipment" in payload.model_fields_set and payload.equipment is not None:
        profile.equipment_json = list(payload.equipment)
    if "is_default" in payload.model_fields_set and payload.is_default is not None:
        if payload.is_default:
            _clear_other_defaults(db, user, exclude_id=profile.id)
        profile.is_default = payload.is_default

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise EquipmentProfileConflictError(
            f"Equipment profile '{profile.name}' already exists"
        ) from exc
    db.refresh(profile)
    return profile


def delete_equipment_profile(db: Session, user: User, profile_id: int) -> None:
    """Delete an equipment profile owned by the user."""
    profile = get_equipment_profile(db, user, profile_id)
    db.delete(profile)
    db.commit()
