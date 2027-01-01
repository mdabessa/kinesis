"""Pydantic schemas for authenticated user profile endpoints."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import AuthMode
from app.models.user import User


class UserProfileRead(BaseModel):
    """Active authenticated user profile returned by /api/v1/auth/me."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    display_name: str
    auth_mode: AuthMode
    multi_user: bool
    created_at: datetime


class UserProfileUpdate(BaseModel):
    """Mutable fields on the authenticated user profile."""

    display_name: str = Field(min_length=1, max_length=120)

    @field_validator("display_name")
    @classmethod
    def _strip_and_require_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("display_name must not be blank")
        return cleaned


def user_to_profile_read(user: User, *, auth_mode: AuthMode) -> UserProfileRead:
    """Serialize a User ORM row together with the active auth mode."""
    return UserProfileRead(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        auth_mode=auth_mode,
        multi_user=auth_mode != AuthMode.SINGLE_USER,
        created_at=user.created_at,
    )
