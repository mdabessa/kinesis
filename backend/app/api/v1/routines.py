"""Routines CRUD, archive, and duplicate API endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.routine import (
    RoutineCreate,
    RoutineDuplicateRequest,
    RoutineListResponse,
    RoutineRead,
    RoutineUpdate,
    routine_to_read,
    routine_to_summary,
)
from app.services import equipment as equipment_service
from app.services import routines as routine_service

router = APIRouter(prefix="/routines", tags=["routines"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("", response_model=RoutineListResponse)
def list_routines_endpoint(
    db: DbSession,
    user: CurrentUser,
    include_archived: bool = False,
    weekday: int | None = Query(default=None, ge=0, le=6),
    equipment_profile_id: int | None = None,
) -> RoutineListResponse:
    """List workout routines owned by the current user."""
    try:
        items = routine_service.list_routines(
            db,
            user,
            include_archived=include_archived,
            weekday=weekday,
            equipment_profile_id=equipment_profile_id,
        )
    except equipment_service.EquipmentProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return RoutineListResponse(
        items=[routine_to_summary(r) for r in items],
        total=len(items),
    )


@router.post("", response_model=RoutineRead, status_code=status.HTTP_201_CREATED)
def create_routine_endpoint(
    payload: RoutineCreate,
    db: DbSession,
    user: CurrentUser,
) -> RoutineRead:
    """Create a new routine template."""
    try:
        routine = routine_service.create_routine(db, user, payload)
    except routine_service.RoutineValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    return routine_to_read(routine)


@router.get("/{routine_id}", response_model=RoutineRead)
def get_routine_endpoint(
    routine_id: int,
    db: DbSession,
    user: CurrentUser,
) -> RoutineRead:
    """Retrieve a routine template with ordered section exercises."""
    try:
        routine = routine_service.get_routine(db, user, routine_id)
    except routine_service.RoutineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return routine_to_read(routine)


@router.patch("/{routine_id}", response_model=RoutineRead)
def update_routine_endpoint(
    routine_id: int,
    payload: RoutineUpdate,
    db: DbSession,
    user: CurrentUser,
) -> RoutineRead:
    """Partially update a routine template."""
    try:
        routine = routine_service.update_routine(db, user, routine_id, payload)
    except routine_service.RoutineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except routine_service.RoutineValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    return routine_to_read(routine)


@router.post(
    "/{routine_id}/duplicate",
    response_model=RoutineRead,
    status_code=status.HTTP_201_CREATED,
)
def duplicate_routine_endpoint(
    routine_id: int,
    db: DbSession,
    user: CurrentUser,
    payload: RoutineDuplicateRequest | None = None,
) -> RoutineRead:
    """Duplicate an existing routine template as an active copy."""
    try:
        routine = routine_service.duplicate_routine(
            db, user, routine_id, new_name=payload.name if payload else None
        )
    except routine_service.RoutineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return routine_to_read(routine)


@router.delete("/{routine_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_routine_endpoint(
    routine_id: int,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Delete a routine template without deleting past workout sessions."""
    try:
        routine_service.delete_routine(db, user, routine_id)
    except routine_service.RoutineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
