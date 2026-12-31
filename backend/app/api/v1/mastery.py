"""Exercise mastery tracking and auto-progression API endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.mastery import (
    ExerciseMasteryItem,
    MasteryOverviewResponse,
    MasteryStatus,
    SkillTreeResponse,
)
from app.services import equipment as equipment_service
from app.services import mastery as mastery_service
from app.services.exercises import ExerciseNotFoundError

router = APIRouter(prefix="/mastery", tags=["mastery"])
exercise_mastery_router = APIRouter(prefix="/exercises", tags=["mastery"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("", response_model=MasteryOverviewResponse)
def get_mastery_overview_endpoint(
    db: DbSession,
    user: CurrentUser,
    movement_family: str | None = None,
    mastery_status: Annotated[MasteryStatus | None, Query(alias="status")] = None,
    equipment_profile_id: int | None = None,
) -> MasteryOverviewResponse:
    """Return mastery overview, status counts, and ready-to-progress suggestions."""
    try:
        return mastery_service.get_mastery_overview(
            db,
            user,
            movement_family=movement_family,
            status=mastery_status,
            equipment_profile_id=equipment_profile_id,
        )
    except equipment_service.EquipmentProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/skill-tree", response_model=SkillTreeResponse)
def get_skill_tree_endpoint(
    db: DbSession,
    user: CurrentUser,
    movement_family: str | None = None,
    equipment_profile_id: int | None = None,
) -> SkillTreeResponse:
    """Return skill tree nodes and intra-branch edges for a movement family."""
    try:
        return mastery_service.get_skill_tree(
            db,
            user,
            movement_family=movement_family,
            equipment_profile_id=equipment_profile_id,
        )
    except equipment_service.EquipmentProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@exercise_mastery_router.get("/{exercise_id}/mastery", response_model=ExerciseMasteryItem)
def get_exercise_mastery_endpoint(
    exercise_id: int,
    db: DbSession,
    user: CurrentUser,
    equipment_profile_id: int | None = None,
) -> ExerciseMasteryItem:
    """Return mastery state and conservative progression guidance for an exercise."""
    try:
        return mastery_service.get_exercise_mastery(
            db,
            user,
            exercise_id,
            equipment_profile_id=equipment_profile_id,
        )
    except (
        ExerciseNotFoundError,
        equipment_service.EquipmentProfileNotFoundError,
    ) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
