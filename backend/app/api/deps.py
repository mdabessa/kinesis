"""Shared FastAPI dependencies."""

from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.db.seed_user import ensure_default_user
from app.db.session import get_db
from app.models.user import User


def get_current_user(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> User:
    """Return the active user (single pre-seeded user in v1; replaceable in M5)."""
    return ensure_default_user(db, request.app.state.settings)
