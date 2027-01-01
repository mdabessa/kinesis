"""Schema-versioned full JSON backup export and restore API endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.backup import (
    BACKUP_SCHEMA_VERSION,
    KinesisBackupImportReport,
    KinesisBackupImportRequest,
    KinesisBackupPayload,
)
from app.services import backup as backup_service

router = APIRouter(prefix="/backup", tags=["backup"])

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/export", response_model=KinesisBackupPayload)
def export_backup_endpoint(
    request: Request,
    response: Response,
    db: DbSession,
    user: CurrentUser,
    download: bool = False,
    publishable_only: bool = False,
) -> KinesisBackupPayload:
    """Export all user training data as a schema-versioned JSON backup."""
    if download:
        response.headers["Content-Disposition"] = (
            f'attachment; filename="kinesis-backup-v{BACKUP_SCHEMA_VERSION}.json"'
        )
    filter_publishable = bool(request.app.state.settings.public_mode or publishable_only)
    return backup_service.export_user_backup(db, user, publishable_only=filter_publishable)


@router.post("/import", response_model=KinesisBackupImportReport)
def import_backup_endpoint(
    request: KinesisBackupImportRequest,
    http_request: Request,
    db: DbSession,
    user: CurrentUser,
) -> KinesisBackupImportReport:
    """Preview or idempotently restore a Kinesis JSON backup."""
    try:
        return backup_service.import_user_backup(
            db,
            user,
            request,
            public_mode=bool(http_request.app.state.settings.public_mode),
        )
    except backup_service.UnsupportedBackupVersionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
