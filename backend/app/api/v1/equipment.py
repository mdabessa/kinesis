"""Equipment profiles CRUD API endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.equipment import (
    EquipmentProfileCreate,
    EquipmentProfileListResponse,
    EquipmentProfileRead,
    EquipmentProfileUpdate,
    equipment_profile_to_read,
)
from app.services import equipment as equipment_service

router = APIRouter(prefix="/equipment-profiles", tags=["equipment-profiles"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("", response_model=EquipmentProfileListResponse)
def list_equipment_profiles_endpoint(
    db: DbSession,
    user: CurrentUser,
) -> EquipmentProfileListResponse:
    """List saved equipment profiles for the current user."""
    profiles = equipment_service.list_equipment_profiles(db, user)
    return EquipmentProfileListResponse(
        items=[equipment_profile_to_read(p) for p in profiles],
        total=len(profiles),
    )


@router.post("", response_model=EquipmentProfileRead, status_code=status.HTTP_201_CREATED)
def create_equipment_profile_endpoint(
    payload: EquipmentProfileCreate,
    db: DbSession,
    user: CurrentUser,
) -> EquipmentProfileRead:
    """Create a new equipment profile."""
    try:
        profile = equipment_service.create_equipment_profile(db, user, payload)
    except equipment_service.EquipmentProfileConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return equipment_profile_to_read(profile)


@router.get("/{profile_id}", response_model=EquipmentProfileRead)
def get_equipment_profile_endpoint(
    profile_id: int,
    db: DbSession,
    user: CurrentUser,
) -> EquipmentProfileRead:
    """Fetch a single equipment profile by ID."""
    try:
        profile = equipment_service.get_equipment_profile(db, user, profile_id)
    except equipment_service.EquipmentProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return equipment_profile_to_read(profile)


@router.patch("/{profile_id}", response_model=EquipmentProfileRead)
def update_equipment_profile_endpoint(
    profile_id: int,
    payload: EquipmentProfileUpdate,
    db: DbSession,
    user: CurrentUser,
) -> EquipmentProfileRead:
    """Partially update an equipment profile."""
    try:
        profile = equipment_service.update_equipment_profile(db, user, profile_id, payload)
    except equipment_service.EquipmentProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except equipment_service.EquipmentProfileConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return equipment_profile_to_read(profile)


@router.delete("/{profile_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_equipment_profile_endpoint(
    profile_id: int,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Delete an equipment profile."""
    try:
        equipment_service.delete_equipment_profile(db, user, profile_id)
    except equipment_service.EquipmentProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
