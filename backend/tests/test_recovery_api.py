"""Tests for Weekly Muscle & Joint Volume / Recovery API."""

from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.main import create_app
from app.services.seed_catalog import seed_database


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


@pytest.fixture
def seeded_client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_url = f"sqlite:///{tmp_path / 'recovery_api.db'}"
    command.upgrade(_alembic_config(db_url), "head")
    seed_database(database_url=db_url)
    app = create_app(Settings(env="test", database_url=db_url))
    with TestClient(app) as client:
        yield client


def _exercise_id(client: TestClient, slug: str) -> int:
    resp = client.get("/api/v1/exercises", params={"q": slug, "limit": 50})
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        if item["slug"] == slug:
            return int(item["id"])
    raise AssertionError(f"Slug '{slug}' not found")


def _log_session(
    client: TestClient,
    exercises: list[dict[str, Any]],
    *,
    started_at: datetime,
    complete: bool = True,
) -> None:
    ended_at = started_at + timedelta(minutes=45) if complete else None
    resp = client.post(
        "/api/v1/sessions",
        json={
            "name": "Recovery Test Session",
            "started_at": started_at.isoformat(),
            "ended_at": ended_at.isoformat() if ended_at else None,
            "prefill_sets": False,
            "exercises": exercises,
        },
    )
    assert resp.status_code == 201, resp.text


def test_empty_recovery_returns_baselines(seeded_client: TestClient) -> None:
    as_of = datetime(2026, 12, 31, 12, 0, tzinfo=UTC)
    resp = seeded_client.get("/api/v1/recovery/weekly", params={"as_of": as_of.isoformat()})
    assert resp.status_code == 200
    body = resp.json()
    assert body["window_days"] == 7
    assert body["summary"] == {
        "sessions_count": 0,
        "total_sets": 0,
        "active_muscles": 0,
        "active_joints": 0,
        "caution_joints": 0,
        "caution_muscles": 0,
    }
    assert len(body["joints"]) == 8
    assert all(j["status"] == "untrained" for j in body["joints"])
    assert len(body["muscles"]) == 10
    assert all(m["status"] == "untrained" for m in body["muscles"])
    assert any("No completed workouts" in alert for alert in body["alerts"])


def test_fractional_muscle_volume_skipped_exclusion_and_window(
    seeded_client: TestClient,
) -> None:
    pushup_id = _exercise_id(seeded_client, "pushup")
    as_of = datetime(2026, 12, 31, 12, 0, tzinfo=UTC)

    # 3 valid + 1 skipped set inside 7d window (60h ago -> fresh)
    _log_session(
        seeded_client,
        [
            {
                "exercise_id": pushup_id,
                "section": "main",
                "sets": [
                    {"reps": 10},
                    {"reps": 10},
                    {"reps": 10},
                    {"reps": 10, "is_skipped": True},
                ],
            }
        ],
        started_at=as_of - timedelta(hours=60),
    )

    # Active incomplete session must be ignored
    _log_session(
        seeded_client,
        [{"exercise_id": pushup_id, "section": "main", "sets": [{"reps": 10}]}],
        started_at=as_of - timedelta(hours=2),
        complete=False,
    )

    # Older session (10 days ago): excluded from 7d, included in 14d
    _log_session(
        seeded_client,
        [{"exercise_id": pushup_id, "section": "main", "sets": [{"reps": 10}, {"reps": 10}]}],
        started_at=as_of - timedelta(days=10),
    )

    w7 = seeded_client.get(
        "/api/v1/recovery/weekly", params={"days": 7, "as_of": as_of.isoformat()}
    ).json()
    assert w7["summary"]["sessions_count"] == 1
    assert w7["summary"]["total_sets"] == 3
    chest_7 = next(m for m in w7["muscles"] if m["muscle"] == "chest")
    assert chest_7["primary_sets"] == 3
    assert chest_7["secondary_sets"] == 0
    assert chest_7["effective_sets"] == 3.0
    assert chest_7["status"] == "fresh"

    # Secondary muscles count as 0.5x
    sec_muscles = [m for m in w7["muscles"] if m["secondary_sets"] == 3]
    assert len(sec_muscles) > 0
    assert sec_muscles[0]["effective_sets"] == 1.5

    w14 = seeded_client.get(
        "/api/v1/recovery/weekly", params={"days": 14, "as_of": as_of.isoformat()}
    ).json()
    assert w14["summary"]["sessions_count"] == 2
    assert w14["summary"]["total_sets"] == 5
    chest_14 = next(m for m in w14["muscles"] if m["muscle"] == "chest")
    assert chest_14["effective_sets"] == 5.0


def test_joint_stress_caution_mobility_and_recency(seeded_client: TestClient) -> None:
    planche_id = _exercise_id(seeded_client, "tuck-planche")
    prayer_id = _exercise_id(seeded_client, "prayer-stretch")
    as_of = datetime(2026, 12, 31, 12, 0, tzinfo=UTC)

    # 8 heavy straight-arm skill sets @ RPE 9 (12h ago) -> caution on shoulders/wrists/elbows
    _log_session(
        seeded_client,
        [
            {
                "exercise_id": planche_id,
                "section": "main",
                "sets": [{"duration_seconds": 12, "rpe": 9.0} for _ in range(8)],
            },
            {
                "exercise_id": prayer_id,
                "section": "cooldown",
                "sets": [{"duration_seconds": 60} for _ in range(4)],
            },
        ],
        started_at=as_of - timedelta(hours=12),
    )

    body = seeded_client.get(
        "/api/v1/recovery/weekly", params={"days": 7, "as_of": as_of.isoformat()}
    ).json()
    assert body["summary"]["caution_joints"] >= 1
    shoulders = next(j for j in body["joints"] if j["joint"] == "shoulders")
    assert shoulders["status"] == "caution"
    assert shoulders["high_load_sets"] == 8
    assert shoulders["stress_score"] >= 14.0  # 8 * 1.75 + cooldown 0.25x
    assert any("High joint/tendon load" in a for a in body["alerts"])

    # Mobility-only cooldown sets add 0.25x stress per set
    _log_session(
        seeded_client,
        [
            {
                "exercise_id": prayer_id,
                "section": "cooldown",
                "sets": [{"duration_seconds": 60} for _ in range(4)],
            }
        ],
        started_at=as_of - timedelta(hours=6),
    )
    body2 = seeded_client.get(
        "/api/v1/recovery/weekly", params={"days": 7, "as_of": as_of.isoformat()}
    ).json()
    shoulders2 = next(j for j in body2["joints"] if j["joint"] == "shoulders")
    assert shoulders2["stress_score"] == pytest.approx(shoulders["stress_score"] + 1.0, abs=0.1)


def test_push_pull_imbalance_alert(seeded_client: TestClient) -> None:
    pushup_id = _exercise_id(seeded_client, "pushup")
    as_of = datetime(2026, 12, 31, 12, 0, tzinfo=UTC)

    _log_session(
        seeded_client,
        [
            {
                "exercise_id": pushup_id,
                "section": "main",
                "sets": [{"reps": 10} for _ in range(6)],
            }
        ],
        started_at=as_of - timedelta(hours=24),
    )
    body = seeded_client.get(
        "/api/v1/recovery/weekly", params={"days": 7, "as_of": as_of.isoformat()}
    ).json()
    assert any("Push volume exceeds 2× pull volume" in a for a in body["alerts"])


def test_recovering_status_within_48h_and_balanced_message(
    seeded_client: TestClient,
) -> None:
    pushup_id = _exercise_id(seeded_client, "pushup")
    pullup_id = _exercise_id(seeded_client, "pullup")
    as_of = datetime(2026, 12, 31, 12, 0, tzinfo=UTC)

    _log_session(
        seeded_client,
        [
            {"exercise_id": pushup_id, "section": "main", "sets": [{"reps": 10}, {"reps": 10}]},
            {"exercise_id": pullup_id, "section": "main", "sets": [{"reps": 8}, {"reps": 8}]},
        ],
        started_at=as_of - timedelta(hours=18),
    )

    body = seeded_client.get(
        "/api/v1/recovery/weekly", params={"days": 7, "as_of": as_of.isoformat()}
    ).json()
    chest = next(m for m in body["muscles"] if m["muscle"] == "chest")
    lats = next(m for m in body["muscles"] if m["muscle"] == "lats")
    assert chest["status"] == "recovering"
    assert lats["status"] == "recovering"
    assert any("well-balanced" in a for a in body["alerts"])
