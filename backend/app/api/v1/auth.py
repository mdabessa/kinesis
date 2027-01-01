"""Authenticated user profile endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import UserProfileRead, UserProfileUpdate, user_to_profile_read
from app.services import auth as auth_service

router = APIRouter(prefix="/auth", tags=["auth"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/me", response_model=UserProfileRead)
def get_me_endpoint(
    request: Request,
    user: CurrentUser,
) -> UserProfileRead:
    """Return the currently authenticated user's profile and auth mode."""
    return user_to_profile_read(user, auth_mode=request.app.state.settings.auth_mode)


@router.patch("/me", response_model=UserProfileRead)
def update_me_endpoint(
    payload: UserProfileUpdate,
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> UserProfileRead:
    """Update the currently authenticated user's display name."""
    updated = auth_service.update_user_display_name(db, user, payload.display_name)
    return user_to_profile_read(updated, auth_mode=request.app.state.settings.auth_mode)
