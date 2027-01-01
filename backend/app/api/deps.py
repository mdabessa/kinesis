"""Shared FastAPI dependencies."""

from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.enums import AuthMode
from app.models.user import User
from app.services import auth as auth_service


def get_current_user(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> User:
    """Return the active user according to KINESIS_AUTH_MODE."""
    try:
        return auth_service.resolve_request_user(request, db)
    except auth_service.AuthUnauthorizedError as exc:
        headers = (
            {"WWW-Authenticate": "Bearer"}
            if request.app.state.settings.auth_mode == AuthMode.OIDC
            else None
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers=headers,
        ) from exc
    except auth_service.AuthForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
