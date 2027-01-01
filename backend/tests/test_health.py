"""Tests for the health endpoint, database setup, and OpenAPI schema."""

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session
from starlette.requests import Request

from app.core.config import Settings
from app.db.session import check_db_connection, create_db_engine, ensure_sqlite_parent_dir, get_db
from app.main import create_app
from app.models.enums import AuthMode


def test_health_ok(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "app": "Kinesis",
        "version": "0.1.0",
        "database": "ok",
        "public_mode": False,
        "auth_mode": "single_user",
    }


def test_health_reports_public_mode(tmp_path: Path) -> None:
    db_url = f"sqlite:///{tmp_path / 'public_health.db'}"
    app = create_app(
        Settings(
            env="test",
            database_url=db_url,
            public_mode=True,
            auth_mode=AuthMode.CLOUDFLARE_ACCESS,
        )
    )
    with TestClient(app) as public_client:
        response = public_client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["public_mode"] is True
    assert response.json()["auth_mode"] == "cloudflare_access"


def test_sqlite_pragmas_enabled(app: FastAPI) -> None:
    with app.state.engine.connect() as conn:
        foreign_keys = conn.execute(text("PRAGMA foreign_keys;")).scalar_one()
        journal_mode = conn.execute(text("PRAGMA journal_mode;")).scalar_one()
    assert foreign_keys == 1
    assert str(journal_mode).lower() == "wal"


def test_memory_sqlite_engine_enables_fk() -> None:
    engine = create_db_engine("sqlite:///:memory:")
    try:
        assert check_db_connection(engine) is True
        with engine.connect() as conn:
            foreign_keys = conn.execute(text("PRAGMA foreign_keys;")).scalar_one()
        assert foreign_keys == 1
    finally:
        engine.dispose()


def test_ensure_sqlite_parent_dir_creates_nested_directory(tmp_path: Path) -> None:
    nested_db = tmp_path / "a" / "b" / "nested.db"
    ensure_sqlite_parent_dir(f"sqlite:///{nested_db}")
    assert nested_db.parent.is_dir()
    ensure_sqlite_parent_dir("sqlite:///:memory:")
    ensure_sqlite_parent_dir("postgresql://user:pass@localhost/kinesis")


def test_health_degraded_when_db_unreachable(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.api.v1.health.check_db_connection", lambda _engine: False)
    response = client.get("/api/v1/health")
    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "app": "Kinesis",
        "version": "0.1.0",
        "database": "error",
        "public_mode": False,
        "auth_mode": "single_user",
    }


def test_check_db_connection_handles_failure() -> None:
    class _FailingEngine:
        def connect(self) -> None:
            raise OperationalError("SELECT 1", {}, Exception("boom"))

    assert check_db_connection(_FailingEngine()) is False  # type: ignore[arg-type]


def test_get_db_dependency_yields_session(app: FastAPI) -> None:
    scope = {
        "type": "http",
        "app": app,
        "method": "GET",
        "path": "/api/v1/health",
        "headers": [],
    }
    request = Request(scope)
    gen = get_db(request)
    session = next(gen)
    assert isinstance(session, Session)
    assert session.execute(text("SELECT 1")).scalar_one() == 1
    with pytest.raises(StopIteration):
        next(gen)


def test_openapi_includes_health(client: TestClient) -> None:
    response = client.get("/openapi.json")
    assert response.status_code == 200
    assert "/api/v1/health" in response.json()["paths"]
