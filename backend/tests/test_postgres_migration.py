"""Tests for PostgreSQL URL normalization, engine tuning, and Alembic DDL compilation."""

import contextlib
import io
import os
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import inspect

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.db.session import create_db_engine, create_session_factory, normalize_database_url
from app.services.auth import get_or_create_user_by_email
from app.services.seed_catalog import seed_database


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    # Escape '%' for ConfigParser when passing percent-encoded URLs via set_main_option
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url.replace("%", "%%"))
    return cfg


def test_normalize_database_url() -> None:
    assert (
        normalize_database_url("postgres://user:pass@db.example.com:5432/kinesis")
        == "postgresql+psycopg://user:pass@db.example.com:5432/kinesis"
    )
    assert (
        normalize_database_url("postgresql+psycopg://user:pass@localhost/kinesis")
        == "postgresql+psycopg://user:pass@localhost/kinesis"
    )
    assert (
        normalize_database_url("postgresql://user:pass@localhost/kinesis")
        == "postgresql://user:pass@localhost/kinesis"
    )
    assert normalize_database_url("sqlite:///./data/kinesis.db") == "sqlite:///./data/kinesis.db"


def test_create_db_engine_postgres_options(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    def fake_create_engine(url: str, **kwargs: Any) -> object:
        captured["url"] = url
        captured["kwargs"] = kwargs
        return object()

    monkeypatch.setattr("app.db.session.create_engine", fake_create_engine)

    create_db_engine("postgres://kinesis:p%40ss@db.internal:5432/kinesis")
    assert captured["url"] == "postgresql+psycopg://kinesis:p%40ss@db.internal:5432/kinesis"
    assert captured["kwargs"]["pool_pre_ping"] is True
    assert "connect_args" not in captured["kwargs"]


def test_alembic_postgresql_offline_ddl_upgrade_and_downgrade() -> None:
    pg_url = "postgresql+psycopg://kinesis:p%40ss%21@localhost:5432/kinesis"

    upgrade_buf = io.StringIO()
    with contextlib.redirect_stdout(upgrade_buf):
        command.upgrade(_alembic_config(pg_url), "head", sql=True)
    upgrade_sql = upgrade_buf.getvalue()

    for table in (
        "users",
        "equipment_profiles",
        "exercises",
        "exercise_media",
        "exercise_relations",
        "routines",
        "routine_exercises",
        "sessions",
        "session_exercises",
        "session_sets",
    ):
        assert f"CREATE TABLE {table} (" in upgrade_sql

    assert "SERIAL NOT NULL" in upgrade_sql
    assert "TIMESTAMP WITH TIME ZONE" in upgrade_sql
    assert "JSON" in upgrade_sql
    assert "CHECK (difficulty >= 1 AND difficulty <= 10)" in upgrade_sql
    assert "FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE" in upgrade_sql
    assert "UNIQUE (user_id, external_source, external_id)" in upgrade_sql

    downgrade_buf = io.StringIO()
    with contextlib.redirect_stdout(downgrade_buf):
        command.downgrade(_alembic_config(pg_url), "head:base", sql=True)
    downgrade_sql = downgrade_buf.getvalue()

    for table in (
        "session_sets",
        "session_exercises",
        "sessions",
        "routine_exercises",
        "routines",
        "exercise_relations",
        "exercise_media",
        "exercises",
        "equipment_profiles",
        "users",
    ):
        assert f"DROP TABLE {table};" in downgrade_sql


@pytest.mark.skipif(
    not os.environ.get("KINESIS_TEST_POSTGRES_URL"),
    reason="Set KINESIS_TEST_POSTGRES_URL to run live PostgreSQL migration verification",
)
def test_live_postgresql_upgrade_seed_and_downgrade() -> None:
    pg_url = normalize_database_url(os.environ["KINESIS_TEST_POSTGRES_URL"])
    cfg = _alembic_config(pg_url)

    command.upgrade(cfg, "head")
    seed_database(database_url=pg_url)

    engine = create_db_engine(pg_url)
    try:
        tables = set(inspect(engine).get_table_names())
        assert {"users", "exercises", "routines", "sessions", "session_sets"}.issubset(tables)

        session_factory = create_session_factory(engine)
        with session_factory() as db:
            alice = get_or_create_user_by_email(db, "alice@pg.test", "Alice")
            bob = get_or_create_user_by_email(db, "bob@pg.test", "Bob")
            assert alice.id != bob.id
            assert Settings(database_url=pg_url).database_url == pg_url
    finally:
        engine.dispose()

    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
