"""Data import API endpoints (Calistree JSON export)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.calistree_import import CalistreeImportReport, CalistreeImportRequest
from app.services.calistree_importer import import_calistree_in_session

router = APIRouter(prefix="/imports", tags=["imports"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.post("/calistree", response_model=CalistreeImportReport)
def import_calistree_endpoint(
    request: CalistreeImportRequest,
    db: DbSession,
    user: CurrentUser,
) -> CalistreeImportReport:
    """Preview (dry_run=true) or execute an idempotent Calistree JSON import."""
    return import_calistree_in_session(db, user, request)
