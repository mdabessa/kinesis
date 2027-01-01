"""Exercises, media assets, and progression relations API endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.enums import ExerciseOrigin, MeasurementType
from app.models.user import User
from app.schemas.exercise import (
    ExerciseCreate,
    ExerciseListResponse,
    ExerciseMediaCreate,
    ExerciseMediaRead,
    ExerciseMergeReport,
    ExerciseMergeRequest,
    ExerciseRead,
    ExerciseRelationCreate,
    ExerciseRelationItem,
    ExerciseRelationsResponse,
    ExerciseUpdate,
    MediaAttributionsResponse,
    exercise_to_read,
    exercise_to_summary,
    media_to_read,
)
from app.services import equipment as equipment_service
from app.services import exercises as exercise_service

router = APIRouter(prefix="/exercises", tags=["exercises"])
media_router = APIRouter(prefix="/media", tags=["media"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@media_router.get("/attributions", response_model=MediaAttributionsResponse)
def list_media_attributions_endpoint(
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> MediaAttributionsResponse:
    """Return aggregated license and attribution credits for publishable media."""
    return exercise_service.list_media_attributions(
        db,
        user,
        public_mode=bool(request.app.state.settings.public_mode),
    )


@router.get("", response_model=ExerciseListResponse)
def list_exercises_endpoint(
    db: DbSession,
    user: CurrentUser,
    q: str | None = None,
    movement_family: str | None = None,
    equipment: str | None = None,
    equipment_profile_id: int | None = None,
    origin: ExerciseOrigin | None = None,
    measurement_type: MeasurementType | None = None,
    min_difficulty: int | None = Query(default=None, ge=1, le=10),
    max_difficulty: int | None = Query(default=None, ge=1, le=10),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> ExerciseListResponse:
    """List and filter exercises visible to the current user."""
    try:
        items, total = exercise_service.list_exercises(
            db,
            user,
            q=q,
            movement_family=movement_family,
            equipment=equipment,
            equipment_profile_id=equipment_profile_id,
            origin=origin,
            measurement_type=measurement_type,
            min_difficulty=min_difficulty,
            max_difficulty=max_difficulty,
            limit=limit,
            offset=offset,
        )
    except equipment_service.EquipmentProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ExerciseListResponse(
        items=[exercise_to_summary(ex) for ex in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=ExerciseRead, status_code=status.HTTP_201_CREATED)
def create_exercise_endpoint(
    payload: ExerciseCreate,
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> ExerciseRead:
    """Create a custom user exercise."""
    public_mode = bool(request.app.state.settings.public_mode)
    try:
        exercise = exercise_service.create_custom_exercise(
            db, user, payload, public_mode=public_mode
        )
    except exercise_service.ExerciseForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except exercise_service.ExerciseConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return exercise_to_read(exercise, publishable_only=public_mode)


@router.get("/{exercise_id}", response_model=ExerciseRead)
def get_exercise_endpoint(
    exercise_id: int,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    publishable_only: bool = False,
) -> ExerciseRead:
    """Retrieve full details for a single exercise."""
    try:
        exercise = exercise_service.get_exercise(db, user, exercise_id)
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    filter_publishable = bool(request.app.state.settings.public_mode or publishable_only)
    return exercise_to_read(exercise, publishable_only=filter_publishable)


@router.patch("/{exercise_id}", response_model=ExerciseRead)
def update_exercise_endpoint(
    exercise_id: int,
    payload: ExerciseUpdate,
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> ExerciseRead:
    """Update a custom exercise owned by the current user."""
    try:
        exercise = exercise_service.update_exercise(db, user, exercise_id, payload)
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except exercise_service.ExerciseForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return exercise_to_read(
        exercise, publishable_only=bool(request.app.state.settings.public_mode)
    )


@router.delete("/{exercise_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_exercise_endpoint(
    exercise_id: int,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Delete a custom exercise owned by the current user."""
    try:
        exercise_service.delete_exercise(db, user, exercise_id)
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except exercise_service.ExerciseForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except exercise_service.ExerciseConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{exercise_id}/relations", response_model=ExerciseRelationsResponse)
def get_exercise_relations_endpoint(
    exercise_id: int,
    db: DbSession,
    user: CurrentUser,
) -> ExerciseRelationsResponse:
    """Return ordered regressions, progressions, variations, and prerequisites."""
    try:
        return exercise_service.get_exercise_relations(db, user, exercise_id)
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/{exercise_id}/relations",
    response_model=ExerciseRelationItem,
    status_code=status.HTTP_201_CREATED,
)
def create_exercise_relation_endpoint(
    exercise_id: int,
    payload: ExerciseRelationCreate,
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> ExerciseRelationItem:
    """Create a relation edge from this exercise to another."""
    try:
        return exercise_service.create_exercise_relation(
            db,
            user,
            exercise_id,
            payload,
            multi_user=bool(request.app.state.settings.is_multi_user),
        )
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except exercise_service.ExerciseForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except exercise_service.ExerciseValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    except exercise_service.ExerciseConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.delete(
    "/{exercise_id}/relations/{relation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_exercise_relation_endpoint(
    exercise_id: int,
    relation_id: int,
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Delete a relation edge originating from this exercise."""
    try:
        exercise_service.delete_exercise_relation(
            db,
            user,
            exercise_id,
            relation_id,
            multi_user=bool(request.app.state.settings.is_multi_user),
        )
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except exercise_service.ExerciseForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{exercise_id}/media",
    response_model=ExerciseMediaRead,
    status_code=status.HTTP_201_CREATED,
)
def add_exercise_media_endpoint(
    exercise_id: int,
    payload: ExerciseMediaCreate,
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> ExerciseMediaRead:
    """Attach a media asset or personal reference link to an exercise."""
    try:
        media = exercise_service.add_exercise_media(
            db,
            user,
            exercise_id,
            payload,
            public_mode=bool(request.app.state.settings.public_mode),
            multi_user=bool(request.app.state.settings.is_multi_user),
        )
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except exercise_service.ExerciseForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return media_to_read(media)


@router.delete(
    "/{exercise_id}/media/{media_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_exercise_media_endpoint(
    exercise_id: int,
    media_id: int,
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Delete a media asset attached to an exercise."""
    try:
        exercise_service.delete_exercise_media(
            db,
            user,
            exercise_id,
            media_id,
            public_mode=bool(request.app.state.settings.public_mode),
            multi_user=bool(request.app.state.settings.is_multi_user),
        )
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except exercise_service.ExerciseForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{exercise_id}/merge", response_model=ExerciseMergeReport)
def merge_placeholder_exercise_endpoint(
    exercise_id: int,
    payload: ExerciseMergeRequest,
    db: DbSession,
    user: CurrentUser,
) -> ExerciseMergeReport:
    """Merge an imported_placeholder exercise into a canonical exercise."""
    try:
        return exercise_service.merge_placeholder_exercise(db, user, exercise_id, payload)
    except exercise_service.ExerciseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except exercise_service.ExerciseForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except exercise_service.ExerciseValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    except exercise_service.ExerciseConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
