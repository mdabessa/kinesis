"""Health check endpoint."""

from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse

from app.db.session import check_db_connection
from app.schemas.health import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check(request: Request) -> HealthResponse | JSONResponse:
    """Return service health and database connectivity status."""
    settings = request.app.state.settings
    db_ok = check_db_connection(request.app.state.engine)

    payload = HealthResponse(
        status="ok" if db_ok else "degraded",
        app=settings.app_name,
        version=settings.app_version,
        database="ok" if db_ok else "error",
        public_mode=settings.public_mode,
        auth_mode=settings.auth_mode,
    )
    if not db_ok:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload.model_dump(),
        )
    return payload
