"""Tests for the Calistree JSON importer service, CLI helper, and API endpoint."""

import json
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.main import create_app
from app.services.calistree_importer import import_calistree_file
from app.services.seed_catalog import seed_database

FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "calistree_sample.json"


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def _load_fixture() -> dict[str, object]:
    data: dict[str, object] = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    return data


@pytest.fixture
def seeded_env(tmp_path: Path) -> Generator[tuple[TestClient, str], None, None]:
    db_url = f"sqlite:///{tmp_path / 'calistree_import.db'}"
    command.upgrade(_alembic_config(db_url), "head")
    seed_database(database_url=db_url)
    app = create_app(Settings(env="test", database_url=db_url))
    with TestClient(app) as client:
        yield client, db_url


def test_calistree_dry_run_makes_no_writes_and_reports_warnings(
    seeded_env: tuple[TestClient, str],
) -> None:
    client, _db_url = seeded_env
    payload = _load_fixture()

    resp = client.post(
        "/api/v1/imports/calistree",
        json={"payload": payload, "dry_run": True},
    )
    assert resp.status_code == 200
    report = resp.json()
    assert report["dry_run"] is True
    assert report["sessions_total"] == 4
    assert report["sessions_imported"] == 2
    assert report["sessions_skipped_duplicate"] == 1
    assert report["sessions_skipped_empty"] == 1
    assert report["empty_exercise_items_skipped"] == 2
    assert report["sets_imported"] == 10
    assert report["exercises_mapped"] == 6
    assert report["placeholders_created"] == 2

    mapped_by_src = {m["source_name"]: m for m in report["mapped_exercises"]}
    assert mapped_by_src["Weighted chinup"]["target_slug"] == "chinup"
    assert mapped_by_src["Weighted chinup"]["match_reason"] == "alias"

    unmapped_names = {u["source_name"] for u in report["unmapped_exercises"]}
    assert unmapped_names == {"Flexão Custom Paralelas", "Custom Mapped Move"}
    assert len(report["warnings"]) == 2

    # Dry run must not write any sessions or placeholders
    assert client.get("/api/v1/sessions").json()["total"] == 0
    placeholders = client.get("/api/v1/exercises", params={"origin": "imported_placeholder"}).json()
    assert placeholders["total"] == 0


def test_calistree_apply_maps_metrics_placeholders_and_idempotency(
    seeded_env: tuple[TestClient, str],
) -> None:
    client, _db_url = seeded_env
    payload = _load_fixture()

    apply_resp = client.post(
        "/api/v1/imports/calistree",
        json={"payload": payload, "dry_run": False},
    )
    assert apply_resp.status_code == 200
    report = apply_resp.json()
    assert report["dry_run"] is False
    assert report["sessions_imported"] == 2
    assert report["placeholders_created"] == 2

    sessions = client.get("/api/v1/sessions").json()["items"]
    assert len(sessions) == 2

    # Inspect older session (Session 1)
    s1_id = next(s["id"] for s in sessions if s["paused_duration_seconds"] == 180)
    s1 = client.get(f"/api/v1/sessions/{s1_id}").json()
    by_slug = {e["exercise"]["slug"]: e for e in s1["exercises"]}

    assert by_slug["chinup"]["sets"][0]["weight_kg"] == pytest.approx(6.0)
    assert by_slug["chinup"]["sets"][0]["reps"] == 10
    assert by_slug["chinup"]["sets"][0]["completed_at"] is not None

    assert by_slug["archer-pushup"]["sets"][0]["reps_other_side"] == 11
    assert by_slug["standing-triceps-stretch"]["sets"][0]["duration_other_side"] == pytest.approx(
        40.0
    )
    assert by_slug["decline-diamond-pushup"]["sets"][0]["length_m"] == pytest.approx(0.47)

    pullup_sets = by_slug["pullup"]["sets"]
    assert pullup_sets[0]["is_eccentric"] is True
    assert pullup_sets[1]["is_skipped"] is True
    assert pullup_sets[1]["completed_at"] is None

    # UTF-8 placeholder created once and reused across sessions
    placeholders = client.get(
        "/api/v1/exercises", params={"origin": "imported_placeholder"}
    ).json()
    assert placeholders["total"] == 2
    ph_names = {p["name"] for p in placeholders["items"]}
    assert "Flexão Custom Paralelas" in ph_names

    # Re-importing the exact same export is idempotent
    second_resp = client.post(
        "/api/v1/imports/calistree",
        json={"payload": payload, "dry_run": False},
    )
    assert second_resp.status_code == 200
    second = second_resp.json()
    assert second["sessions_imported"] == 0
    assert second["sessions_skipped_duplicate"] == 3
    assert second["sessions_skipped_empty"] == 1
    assert client.get("/api/v1/sessions").json()["total"] == 2


def test_calistree_override_and_keep_empty_options(
    seeded_env: tuple[TestClient, str],
) -> None:
    client, _db_url = seeded_env
    payload = _load_fixture()

    resp = client.post(
        "/api/v1/imports/calistree",
        json={
            "payload": payload,
            "dry_run": False,
            "skip_empty_exercises": False,
            "skip_empty_sessions": False,
            "exercise_mapping": {
                "Custom Mapped Move": "dip",
                "Broken Override": "does-not-exist",
            },
        },
    )
    assert resp.status_code == 200
    report = resp.json()
    assert report["sessions_imported"] == 3
    assert report["sessions_skipped_empty"] == 0
    assert report["empty_exercise_items_skipped"] == 0
    assert any("unknown slug 'does-not-exist'" in w for w in report["warnings"])

    mapped_by_src = {m["source_name"]: m for m in report["mapped_exercises"]}
    assert mapped_by_src["Custom Mapped Move"]["target_slug"] == "dip"
    assert mapped_by_src["Custom Mapped Move"]["match_reason"] == "override"


def test_calistree_cli_file_helper(seeded_env: tuple[TestClient, str]) -> None:
    _client, db_url = seeded_env
    dry = import_calistree_file(FIXTURE_PATH, database_url=db_url, dry_run=True)
    assert dry.dry_run is True
    assert dry.sessions_imported == 2

    applied = import_calistree_file(FIXTURE_PATH, database_url=db_url, dry_run=False)
    assert applied.dry_run is False
    assert applied.sessions_imported == 2
