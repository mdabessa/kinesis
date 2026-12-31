"""Weekly muscle volume and joint/tendon recovery API endpoints."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.recovery import WeeklyRecoveryResponse
from app.services import recovery as recovery_service

router = APIRouter(prefix="/recovery", tags=["recovery"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/weekly", response_model=WeeklyRecoveryResponse)
def get_weekly_recovery_endpoint(
    db: DbSession,
    user: CurrentUser,
    days: Annotated[int, Query(ge=1, le=28)] = 7,
    as_of: datetime | None = None,
) -> WeeklyRecoveryResponse:
    """Return weekly muscle set volume, joint/tendon stress, and recovery alerts."""
    return recovery_service.get_weekly_recovery(db, user, days=days, as_of=as_of)
