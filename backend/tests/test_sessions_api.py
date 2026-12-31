"""Tests for the Sessions & History API."""

from collections.abc import Generator
from pathlib import Path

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
    db_url = f"sqlite:///{tmp_path / 'sessions_api.db'}"
    command.upgrade(_alembic_config(db_url), "head")
    seed_database(database_url=db_url)
    app = create_app(Settings(env="test", database_url=db_url))
    with TestClient(app) as client:
        yield client


def _ex_id(client: TestClient, slug: str) -> int:
    resp = client.get("/api/v1/exercises", params={"q": slug, "limit": 50})
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        if item["slug"] == slug:
            return int(item["id"])
    raise AssertionError(f"Slug '{slug}' not found")


def test_start_from_routine_log_metrics_swap_add_extra_and_complete(
    seeded_client: TestClient,
) -> None:
    archer = _ex_id(seeded_client, "archer-pushup")
    diamond = _ex_id(seeded_client, "diamond-pushup")
    lsit = _ex_id(seeded_client, "parallettes-l-sit")
    dip = _ex_id(seeded_client, "single-bar-dip")

    routine = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "Push & Skills",
            "exercises": [
                {
                    "exercise_id": archer,
                    "section": "main",
                    "target_sets": 2,
                    "target_reps": 11,
                },
                {
                    "exercise_id": lsit,
                    "section": "main",
                    "target_sets": 1,
                    "target_duration_seconds": 20,
                    "target_weight_kg": 0.0,
                },
            ],
        },
    ).json()
    rid = routine["id"]

    # Start session from routine with prefilled sets
    start_resp = seeded_client.post(
        "/api/v1/sessions",
        json={
            "routine_id": rid,
            "started_at": "2026-12-30T10:00:00Z",
            "prefill_sets": True,
        },
    )
    assert start_resp.status_code == 201
    sess = start_resp.json()
    sid = sess["id"]
    assert sess["name"] == "Push & Skills"
    assert sess["is_completed"] is False
    assert sess["exercise_count"] == 2
    assert sess["total_sets"] == 3
    assert sess["completed_sets"] == 0

    archer_se = sess["exercises"][0]
    lsit_se = sess["exercises"][1]
    set1_id = archer_se["sets"][0]["id"]
    set2_id = archer_se["sets"][1]["id"]

    # Update set 1 with full unilateral + modifier metrics
    upd_set = seeded_client.patch(
        f"/api/v1/sessions/{sid}/exercises/{archer_se['id']}/sets/{set1_id}",
        json={
            "reps": 11,
            "reps_other_side": 11,
            "duration_seconds": 28.268,
            "weight_kg": 6.0,
            "weight_other_side": 6.0,
            "length_m": 0.47,
            "band_assistance": "light",
            "tempo": "3-1-1-0",
            "rpe": 8.5,
            "is_eccentric": True,
            "completed_at": "2026-12-30T10:12:00Z",
        },
    )
    assert upd_set.status_code == 200
    s1 = upd_set.json()
    assert s1["reps_other_side"] == 11
    assert s1["duration_seconds"] == pytest.approx(28.268)
    assert s1["weight_kg"] == pytest.approx(6.0)
    assert s1["length_m"] == pytest.approx(0.47)
    assert s1["band_assistance"] == "light"
    assert s1["tempo"] == "3-1-1-0"
    assert s1["rpe"] == pytest.approx(8.5)
    assert s1["is_eccentric"] is True

    # Mark set 2 as skipped and delete an extra appended set
    skipped = seeded_client.patch(
        f"/api/v1/sessions/{sid}/exercises/{archer_se['id']}/sets/{set2_id}",
        json={"is_skipped": True},
    )
    assert skipped.status_code == 200
    assert skipped.json()["is_skipped"] is True

    extra_set = seeded_client.post(
        f"/api/v1/sessions/{sid}/exercises/{lsit_se['id']}/sets",
        json={"duration_seconds": 22.0, "completed_at": "2026-12-30T10:25:00Z"},
    )
    assert extra_set.status_code == 201
    assert extra_set.json()["set_order"] == 2
    assert (
        seeded_client.delete(
            f"/api/v1/sessions/{sid}/exercises/{lsit_se['id']}/sets/{extra_set.json()['id']}"
        ).status_code
        == 204
    )

    # Swap progression on session exercise (Archer -> Diamond)
    swap = seeded_client.patch(
        f"/api/v1/sessions/{sid}/exercises/{archer_se['id']}",
        json={"exercise_id": diamond, "section": "main", "sort_order": 0, "notes": "Swapped"},
    )
    assert swap.status_code == 200
    assert swap.json()["exercise"]["slug"] == "diamond-pushup"
    assert swap.json()["notes"] == "Swapped"

    # Add extra ad-hoc exercise and then remove another added one
    added = seeded_client.post(
        f"/api/v1/sessions/{sid}/exercises",
        json={
            "exercise_id": dip,
            "section": "cooldown",
            "notes": "Finisher",
            "sets": [{"reps": 15, "completed_at": "2026-12-30T10:40:00Z"}],
        },
    )
    assert added.status_code == 201
    added_id = added.json()["id"]
    assert len(added.json()["sets"]) == 1

    # Patch session metadata and complete
    meta = seeded_client.patch(
        f"/api/v1/sessions/{sid}",
        json={"notes": "Felt strong", "paused_duration_seconds": 120},
    )
    assert meta.status_code == 200
    assert meta.json()["paused_duration_seconds"] == 120

    done = seeded_client.post(
        f"/api/v1/sessions/{sid}/complete",
        json={"ended_at": "2026-12-30T10:50:00Z", "paused_duration_seconds": 300},
    )
    assert done.status_code == 200
    completed = done.json()
    assert completed["is_completed"] is True
    # 50 minutes (3000s) - 300s pause = 2700s active
    assert completed["active_duration_seconds"] == 2700
    assert completed["completed_sets"] == 2

    # Remove the extra ad-hoc exercise
    assert seeded_client.delete(f"/api/v1/sessions/{sid}/exercises/{added_id}").status_code == 204

    # Original routine MUST be 100% unchanged
    routine_after = seeded_client.get(f"/api/v1/routines/{rid}").json()
    assert [e["exercise"]["slug"] for e in routine_after["exercises"]] == [
        "archer-pushup",
        "parallettes-l-sit",
    ]


def test_ad_hoc_offline_idempotency_filters_and_delete(seeded_client: TestClient) -> None:
    pullup = _ex_id(seeded_client, "pullup")

    synced = seeded_client.post(
        "/api/v1/sessions",
        json={
            "name": "Park Pull",
            "started_at": "2026-12-28T15:00:00Z",
            "ended_at": "2026-12-28T15:45:00Z",
            "external_source": "offline_pwa",
            "external_id": "draft-123",
            "exercises": [
                {
                    "exercise_id": pullup,
                    "section": "main",
                    "sets": [{"reps": 10, "weight_kg": 6.0}],
                }
            ],
        },
    )
    assert synced.status_code == 201
    synced_id = synced.json()["id"]

    # Duplicate external_source + external_id -> 409
    dup = seeded_client.post(
        "/api/v1/sessions",
        json={
            "name": "Park Pull Dup",
            "external_source": "offline_pwa",
            "external_id": "draft-123",
        },
    )
    assert dup.status_code == 409

    # Active ad-hoc session
    active = seeded_client.post(
        "/api/v1/sessions",
        json={"name": "Live", "started_at": "2026-12-30T15:00:00Z"},
    )
    assert active.status_code == 201

    assert seeded_client.get("/api/v1/sessions", params={"status": "active"}).json()["total"] == 1
    assert (
        seeded_client.get("/api/v1/sessions", params={"status": "completed"}).json()["total"] == 1
    )
    ranged = seeded_client.get(
        "/api/v1/sessions",
        params={"date_from": "2026-12-29T00:00:00Z", "date_to": "2026-12-31T00:00:00Z"},
    ).json()
    assert ranged["total"] == 1
    assert ranged["items"][0]["name"] == "Live"

    assert seeded_client.delete(f"/api/v1/sessions/{synced_id}").status_code == 204
    assert seeded_client.get(f"/api/v1/sessions/{synced_id}").status_code == 404


def test_per_exercise_history_and_last_performed(seeded_client: TestClient) -> None:
    pullup = _ex_id(seeded_client, "pullup")
    unused = _ex_id(seeded_client, "bow-pose")

    # Older session
    seeded_client.post(
        "/api/v1/sessions",
        json={
            "name": "Day 1",
            "started_at": "2026-12-20T10:00:00Z",
            "ended_at": "2026-12-20T10:40:00Z",
            "exercises": [
                {
                    "exercise_id": pullup,
                    "sets": [
                        {"reps": 8, "weight_kg": 6.0},
                        {"reps": 999, "weight_kg": 200.0, "is_skipped": True},
                    ],
                }
            ],
        },
    )
    # Recent completed session
    seeded_client.post(
        "/api/v1/sessions",
        json={
            "name": "Day 2",
            "started_at": "2026-12-25T10:00:00Z",
            "ended_at": "2026-12-25T10:45:00Z",
            "exercises": [
                {
                    "exercise_id": pullup,
                    "sets": [
                        {"reps": 10, "weight_kg": 12.0, "duration_seconds": 35.0},
                    ],
                }
            ],
        },
    )
    # Current active session (excluded from last-performed cue)
    active = seeded_client.post(
        "/api/v1/sessions",
        json={
            "name": "Day 3 Live",
            "started_at": "2026-12-30T10:00:00Z",
            "exercises": [{"exercise_id": pullup, "sets": [{"reps": 3}]}],
        },
    ).json()

    history = seeded_client.get(f"/api/v1/exercises/{pullup}/history").json()
    assert history["total"] == 3
    assert [e["session_name"] for e in history["entries"]] == ["Day 3 Live", "Day 2", "Day 1"]
    # Skipped bogus set (999 reps / 200 kg) must be ignored
    assert history["best_reps"] == 10
    assert history["best_weight_kg"] == pytest.approx(12.0)
    assert history["best_duration_seconds"] == pytest.approx(35.0)

    last = seeded_client.get(
        f"/api/v1/exercises/{pullup}/last-performed",
        params={"exclude_session_id": active["id"]},
    ).json()
    assert last["entry"]["session_name"] == "Day 2"
    assert last["entry"]["sets"][0]["reps"] == 10

    never = seeded_client.get(f"/api/v1/exercises/{unused}/last-performed").json()
    assert never["entry"] is None


def test_session_error_handling(seeded_client: TestClient) -> None:
    assert seeded_client.get("/api/v1/sessions/999999").status_code == 404
    assert (
        seeded_client.patch("/api/v1/sessions/999999", json={"notes": "x"}).status_code == 404
    )
    assert seeded_client.post("/api/v1/sessions/999999/complete").status_code == 404
    assert seeded_client.delete("/api/v1/sessions/999999").status_code == 404

    assert (
        seeded_client.post("/api/v1/sessions", json={"routine_id": 999999}).status_code == 422
    )
    assert (
        seeded_client.post(
            "/api/v1/sessions",
            json={"exercises": [{"exercise_id": 999999}]},
        ).status_code
        == 422
    )
    assert (
        seeded_client.post(
            "/api/v1/sessions",
            json={"paused_duration_seconds": -5},
        ).status_code
        == 422
    )

    assert seeded_client.get("/api/v1/exercises/999999/history").status_code == 404
    assert seeded_client.get("/api/v1/exercises/999999/last-performed").status_code == 404

    pullup = _ex_id(seeded_client, "pullup")
    sess = seeded_client.post("/api/v1/sessions", json={"name": "Empty"}).json()
    sid = sess["id"]
    assert (
        seeded_client.post(
            f"/api/v1/sessions/{sid}/exercises", json={"exercise_id": 999999}
        ).status_code
        == 422
    )
    se = seeded_client.post(
        f"/api/v1/sessions/{sid}/exercises", json={"exercise_id": pullup}
    ).json()
    assert (
        seeded_client.patch(
            f"/api/v1/sessions/{sid}/exercises/{se['id']}",
            json={"exercise_id": 999999},
        ).status_code
        == 422
    )
    assert (
        seeded_client.post(
            f"/api/v1/sessions/{sid}/exercises/999999/sets", json={"reps": 5}
        ).status_code
        == 404
    )
    assert (
        seeded_client.patch(
            f"/api/v1/sessions/{sid}/exercises/{se['id']}/sets/999999", json={"reps": 5}
        ).status_code
        == 404
    )
    assert (
        seeded_client.delete(
            f"/api/v1/sessions/{sid}/exercises/{se['id']}/sets/999999"
        ).status_code
        == 404
    )
    assert (
        seeded_client.delete(f"/api/v1/sessions/{sid}/exercises/999999").status_code == 404
    )
