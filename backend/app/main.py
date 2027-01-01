"""FastAPI application factory and entrypoint."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.responses import FileResponse

from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.db.session import create_db_engine, create_session_factory


def _mount_static_spa(application: FastAPI, static_dir: str | None) -> None:
    """Serve pre-built static PWA files with SPA fallback when configured."""
    if not static_dir:
        return
    static_root = Path(static_dir).resolve()
    if not static_root.is_dir():
        return

    index_file = static_root / "index.html"

    @application.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")

        if full_path:
            candidate = (static_root / full_path).resolve()
            if candidate.is_relative_to(static_root) and candidate.is_file():
                if full_path.startswith("assets/"):
                    cache_control = "public, max-age=31536000, immutable"
                elif full_path.startswith("media/"):
                    cache_control = "public, max-age=86400"
                else:
                    cache_control = "no-cache"
                return FileResponse(candidate, headers={"Cache-Control": cache_control})

        if index_file.is_file():
            return FileResponse(index_file, headers={"Cache-Control": "no-cache"})
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the Kinesis FastAPI application."""
    cfg = settings or get_settings()
    engine = create_db_engine(cfg.database_url)
    session_factory = create_session_factory(engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            app.state.engine.dispose()

    application = FastAPI(
        title=cfg.app_name,
        version=cfg.app_version,
        debug=cfg.debug,
        lifespan=lifespan,
    )
    application.state.settings = cfg
    application.state.engine = engine
    application.state.session_factory = session_factory
    application.include_router(api_router, prefix=cfg.api_v1_prefix)
    _mount_static_spa(application, cfg.static_dir)
    return application


app = create_app()
