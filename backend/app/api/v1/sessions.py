"""Workout sessions, sets, and exercise history API endpoints."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.session import (
    ExerciseHistoryResponse,
    LastPerformedResponse,
    SessionCompleteRequest,
    SessionCreate,
    SessionExerciseCreate,
    SessionExerciseRead,
    SessionExerciseUpdate,
    SessionListResponse,
    SessionRead,
    SessionSetCreate,
    SessionSetRead,
    SessionSetUpdate,
    SessionUpdate,
    session_exercise_to_read,
    session_set_to_read,
    session_to_read,
    session_to_summary,
)
from app.services import sessions as session_service

router = APIRouter(prefix="/sessions", tags=["sessions"])
exercise_history_router = APIRouter(prefix="/exercises", tags=["history"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("", response_model=SessionListResponse)
def list_sessions_endpoint(
    db: DbSession,
    user: CurrentUser,
    routine_id: int | None = None,
    status_filter: Annotated[Literal["active", "completed"] | None, Query(alias="status")] = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    limit: int = Query(default=30, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> SessionListResponse:
    """List workout sessions for the current user."""
    items, total = session_service.list_sessions(
        db,
        user,
        routine_id=routine_id,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )
    return SessionListResponse(
        items=[session_to_summary(s) for s in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=SessionRead, status_code=status.HTTP_201_CREATED)
def create_session_endpoint(
    payload: SessionCreate,
    db: DbSession,
    user: CurrentUser,
) -> SessionRead:
    """Start a new session from a routine template or ad-hoc."""
    try:
        session = session_service.create_session(db, user, payload)
    except session_service.SessionConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except session_service.SessionValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    return session_to_read(session)


@router.get("/{session_id}", response_model=SessionRead)
def get_session_endpoint(
    session_id: int,
    db: DbSession,
    user: CurrentUser,
) -> SessionRead:
    """Retrieve a single workout session with ordered exercises and sets."""
    try:
        session = session_service.get_session(db, user, session_id)
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return session_to_read(session)


@router.patch("/{session_id}", response_model=SessionRead)
def update_session_endpoint(
    session_id: int,
    payload: SessionUpdate,
    db: DbSession,
    user: CurrentUser,
) -> SessionRead:
    """Update session metadata such as notes, pause duration, or timestamps."""
    try:
        session = session_service.update_session(db, user, session_id, payload)
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return session_to_read(session)


@router.post("/{session_id}/complete", response_model=SessionRead)
def complete_session_endpoint(
    session_id: int,
    db: DbSession,
    user: CurrentUser,
    payload: SessionCompleteRequest | None = None,
) -> SessionRead:
    """Mark a session as completed."""
    try:
        session = session_service.complete_session(db, user, session_id, payload)
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return session_to_read(session)


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session_endpoint(
    session_id: int,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Delete a workout session and all nested exercises/sets."""
    try:
        session_service.delete_session(db, user, session_id)
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{session_id}/exercises",
    response_model=SessionExerciseRead,
    status_code=status.HTTP_201_CREATED,
)
def add_session_exercise_endpoint(
    session_id: int,
    payload: SessionExerciseCreate,
    db: DbSession,
    user: CurrentUser,
) -> SessionExerciseRead:
    """Add an exercise (e.g., extra ad-hoc movement) to a session."""
    try:
        se = session_service.add_session_exercise(db, user, session_id, payload)
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except session_service.SessionValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    return session_exercise_to_read(se)


@router.patch(
    "/{session_id}/exercises/{session_exercise_id}",
    response_model=SessionExerciseRead,
)
def update_session_exercise_endpoint(
    session_id: int,
    session_exercise_id: int,
    payload: SessionExerciseUpdate,
    db: DbSession,
    user: CurrentUser,
) -> SessionExerciseRead:
    """Update a session exercise (supports mid-workout progression swap)."""
    try:
        se = session_service.update_session_exercise(
            db, user, session_id, session_exercise_id, payload
        )
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except session_service.SessionValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    return session_exercise_to_read(se)


@router.delete(
    "/{session_id}/exercises/{session_exercise_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_session_exercise_endpoint(
    session_id: int,
    session_exercise_id: int,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Remove an exercise from a session."""
    try:
        session_service.delete_session_exercise(db, user, session_id, session_exercise_id)
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{session_id}/exercises/{session_exercise_id}/sets",
    response_model=SessionSetRead,
    status_code=status.HTTP_201_CREATED,
)
def add_session_set_endpoint(
    session_id: int,
    session_exercise_id: int,
    payload: SessionSetCreate,
    db: DbSession,
    user: CurrentUser,
) -> SessionSetRead:
    """Append a set to a session exercise."""
    try:
        item = session_service.add_session_set(db, user, session_id, session_exercise_id, payload)
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return session_set_to_read(item)


@router.patch(
    "/{session_id}/exercises/{session_exercise_id}/sets/{set_id}",
    response_model=SessionSetRead,
)
def update_session_set_endpoint(
    session_id: int,
    session_exercise_id: int,
    set_id: int,
    payload: SessionSetUpdate,
    db: DbSession,
    user: CurrentUser,
) -> SessionSetRead:
    """Update a logged set."""
    try:
        item = session_service.update_session_set(
            db, user, session_id, session_exercise_id, set_id, payload
        )
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return session_set_to_read(item)


@router.delete(
    "/{session_id}/exercises/{session_exercise_id}/sets/{set_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_session_set_endpoint(
    session_id: int,
    session_exercise_id: int,
    set_id: int,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Delete a logged set."""
    try:
        session_service.delete_session_set(db, user, session_id, session_exercise_id, set_id)
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@exercise_history_router.get("/{exercise_id}/history", response_model=ExerciseHistoryResponse)
def get_exercise_history_endpoint(
    exercise_id: int,
    db: DbSession,
    user: CurrentUser,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> ExerciseHistoryResponse:
    """Retrieve per-exercise history and best non-skipped metrics."""
    try:
        return session_service.get_exercise_history(
            db, user, exercise_id, limit=limit, offset=offset
        )
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@exercise_history_router.get("/{exercise_id}/last-performed", response_model=LastPerformedResponse)
def get_exercise_last_performed_endpoint(
    exercise_id: int,
    db: DbSession,
    user: CurrentUser,
    exclude_session_id: int | None = None,
) -> LastPerformedResponse:
    """Retrieve the most recent performed sets for an exercise."""
    try:
        return session_service.get_exercise_last_performed(
            db, user, exercise_id, exclude_session_id=exclude_session_id
        )
    except session_service.SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
