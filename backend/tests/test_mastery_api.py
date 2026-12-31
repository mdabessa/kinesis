"""Tests for Exercise Mastery tracking and conservative Auto-Progression API."""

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
    db_url = f"sqlite:///{tmp_path / 'mastery_api.db'}"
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
    exercise_id: int,
    sets: list[dict[str, Any]],
    *,
    started_at: datetime,
    complete: bool = True,
) -> dict[str, Any]:
    ended_at = started_at + timedelta(minutes=40) if complete else None
    payload: dict[str, Any] = {
        "name": "Mastery Test Session",
        "started_at": started_at.isoformat(),
        "ended_at": ended_at.isoformat() if ended_at else None,
        "prefill_sets": False,
        "exercises": [
            {
                "exercise_id": exercise_id,
                "section": "main",
                "sets": sets,
            }
        ],
    }
    resp = client.post("/api/v1/sessions", json=payload)
    assert resp.status_code == 201, resp.text
    return dict(resp.json())


def test_mastery_multi_session_distinct_days_and_suggestion(seeded_client: TestClient) -> None:
    pushup_id = _exercise_id(seeded_client, "pushup")
    base = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)

    clean_pushup_sets = [{"reps": 12, "rpe": 7.5} for _ in range(3)]

    # Log 2 sessions on distinct days -> working_on (2/3), no suggestion yet
    _log_session(seeded_client, pushup_id, clean_pushup_sets, started_at=base)
    _log_session(seeded_client, pushup_id, clean_pushup_sets, started_at=base + timedelta(days=2))

    # Active (incomplete) session must not count
    _log_session(
        seeded_client,
        pushup_id,
        clean_pushup_sets,
        started_at=base + timedelta(days=3),
        complete=False,
    )

    mid = seeded_client.get(f"/api/v1/exercises/{pushup_id}/mastery")
    assert mid.status_code == 200
    mid_body = mid.json()
    assert mid_body["status"] == "working_on"
    assert mid_body["qualifying_sessions"] == 2
    assert mid_body["criteria"]["required_sessions"] == 3
    assert mid_body["progress_percent"] == 67
    assert mid_body["suggestion"] is None

    # Second completed session on the same calendar day as session 2 must NOT double-count
    _log_session(
        seeded_client,
        pushup_id,
        clean_pushup_sets,
        started_at=base + timedelta(days=2, hours=6),
    )
    same_day = seeded_client.get(f"/api/v1/exercises/{pushup_id}/mastery").json()
    assert same_day["qualifying_sessions"] == 2
    assert same_day["status"] == "working_on"

    # Third distinct calendar day -> mastered + suggestion
    _log_session(seeded_client, pushup_id, clean_pushup_sets, started_at=base + timedelta(days=5))
    done = seeded_client.get(f"/api/v1/exercises/{pushup_id}/mastery").json()
    assert done["status"] == "mastered"
    assert done["qualifying_sessions"] == 3
    assert done["progress_percent"] == 100
    assert done["last_qualifying_at"] is not None
    suggestion = done["suggestion"]
    assert suggestion is not None
    assert suggestion["from_exercise"]["slug"] == "pushup"
    assert suggestion["to_exercise"]["slug"] != "pushup"
    assert "clean sessions" in suggestion["reason"]
    assert "adapt" in suggestion["safety_note"]

    # Overview reflects mastered count and includes suggestion
    overview = seeded_client.get("/api/v1/mastery", params={"movement_family": "push"}).json()
    assert overview["summary"]["mastered_count"] == 1
    assert len(overview["suggestions"]) == 1
    assert overview["suggestions"][0]["from_exercise"]["slug"] == "pushup"

    only_mastered = seeded_client.get(
        "/api/v1/mastery", params={"movement_family": "push", "status": "mastered"}
    ).json()
    assert [i["exercise"]["slug"] for i in only_mastered["items"]] == ["pushup"]


def test_rpe_guard_blocks_high_rpe_sessions(seeded_client: TestClient) -> None:
    pushup_id = _exercise_id(seeded_client, "pushup")
    base = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)

    high_rpe_sets = [{"reps": 12, "rpe": 9.5} for _ in range(3)]
    for day in (0, 2, 4):
        _log_session(
            seeded_client, pushup_id, high_rpe_sets, started_at=base + timedelta(days=day)
        )

    body = seeded_client.get(f"/api/v1/exercises/{pushup_id}/mastery").json()
    assert body["status"] == "working_on"
    assert body["qualifying_sessions"] == 0
    assert body["high_rpe_blocked_sessions"] == 3
    assert body["suggestion"] is None
    assert "RPE" in body["guidance"]


def test_band_assistance_and_eccentric_guards(seeded_client: TestClient) -> None:
    pullup_id = _exercise_id(seeded_client, "pullup")
    ecc_pushup_id = _exercise_id(seeded_client, "pushup-eccentric")
    base = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)

    # Pullup with band assistance / eccentrics should be blocked
    band_sets = [{"reps": 10, "band_assistance": "medium", "rpe": 7.0} for _ in range(3)]
    ecc_sets = [{"reps": 10, "is_eccentric": True, "rpe": 7.0} for _ in range(3)]
    _log_session(seeded_client, pullup_id, band_sets, started_at=base)
    _log_session(seeded_client, pullup_id, ecc_sets, started_at=base + timedelta(days=2))

    pullup_mastery = seeded_client.get(f"/api/v1/exercises/{pullup_id}/mastery").json()
    assert pullup_mastery["status"] == "working_on"
    assert pullup_mastery["qualifying_sessions"] == 0
    assert pullup_mastery["assisted_blocked_sessions"] == 2
    assert "unassisted" in pullup_mastery["guidance"].lower()

    # Explicitly eccentric exercise SHOULD accept is_eccentric=True sets
    ecc_target_sets = [{"reps": 8, "is_eccentric": True, "rpe": 7.0} for _ in range(3)]
    for day in (0, 2, 4):
        _log_session(
            seeded_client,
            ecc_pushup_id,
            ecc_target_sets,
            started_at=base + timedelta(days=day),
        )
    ecc_mastery = seeded_client.get(f"/api/v1/exercises/{ecc_pushup_id}/mastery").json()
    assert ecc_mastery["status"] == "mastered"
    assert ecc_mastery["qualifying_sessions"] == 3


def test_unilateral_balance_and_tendon_protective_tier(seeded_client: TestClient) -> None:
    archer_id = _exercise_id(seeded_client, "archer-pushup")
    base = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)

    # Check tendon-protective criteria (difficulty 6 -> 4 sessions, max_rpe 8.0)
    init = seeded_client.get(f"/api/v1/exercises/{archer_id}/mastery").json()
    assert init["criteria"]["tendon_protective"] is True
    assert init["criteria"]["is_unilateral"] is True
    assert init["criteria"]["required_sessions"] == 4
    assert init["criteria"]["max_rpe"] == 8.0
    assert init["status"] == "locked"

    # Asymmetric reps (8/6) do not qualify
    asym_sets = [{"reps": 8, "reps_other_side": 6, "rpe": 7.0} for _ in range(3)]
    _log_session(seeded_client, archer_id, asym_sets, started_at=base)

    # Symmetrical reps at RPE 8.5 exceed tendon-protective cap (8.0)
    hard_sets = [{"reps": 8, "reps_other_side": 8, "rpe": 8.5} for _ in range(3)]
    _log_session(seeded_client, archer_id, hard_sets, started_at=base + timedelta(days=2))

    mid = seeded_client.get(f"/api/v1/exercises/{archer_id}/mastery").json()
    assert mid["qualifying_sessions"] == 0
    assert mid["high_rpe_blocked_sessions"] == 1
    assert mid["status"] == "working_on"

    # 3 clean sessions still not enough (need 4)
    clean_sets = [{"reps": 8, "reps_other_side": 8, "rpe": 7.5} for _ in range(3)]
    for day in (4, 6, 8):
        _log_session(seeded_client, archer_id, clean_sets, started_at=base + timedelta(days=day))
    after_three = seeded_client.get(f"/api/v1/exercises/{archer_id}/mastery").json()
    assert after_three["qualifying_sessions"] == 3
    assert after_three["status"] == "working_on"

    # 4th clean distinct-day session achieves mastery
    _log_session(seeded_client, archer_id, clean_sets, started_at=base + timedelta(days=10))
    done = seeded_client.get(f"/api/v1/exercises/{archer_id}/mastery").json()
    assert done["qualifying_sessions"] == 4
    assert done["status"] == "mastered"


def test_equipment_profile_filter_and_not_found(seeded_client: TestClient) -> None:
    pushup_id = _exercise_id(seeded_client, "pushup")
    wall_pushup_id = _exercise_id(seeded_client, "wall-pushup")

    # Root exercise with no regressions is "available"
    wall_m = seeded_client.get(f"/api/v1/exercises/{wall_pushup_id}/mastery").json()
    assert wall_m["status"] == "available"

    # Master pushup (all default progressions are floor/box -> test equipment profile filter)
    base = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
    for day in (0, 2, 4):
        _log_session(
            seeded_client,
            pushup_id,
            [{"reps": 12, "rpe": 7.0} for _ in range(3)],
            started_at=base + timedelta(days=day),
        )

    floor_profile = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={"name": "Floor Only", "equipment": ["floor"]},
    ).json()

    overview = seeded_client.get(
        "/api/v1/mastery", params={"equipment_profile_id": floor_profile["id"]}
    ).json()
    for item in overview["items"]:
        assert set(item["exercise"]["default_equipment"]).issubset({"floor"})
    for s in overview["suggestions"]:
        assert set(s["to_exercise"]["default_equipment"]).issubset({"floor"})

    # 404 handling
    assert seeded_client.get("/api/v1/exercises/999999/mastery").status_code == 404
    assert (
        seeded_client.get("/api/v1/mastery", params={"equipment_profile_id": 999999}).status_code
        == 404
    )
    assert (
        seeded_client.get(
            f"/api/v1/exercises/{pushup_id}/mastery",
            params={"equipment_profile_id": 999999},
        ).status_code
        == 404
    )


def test_skill_tree_endpoint_branch_edges_and_equipment_filter(
    seeded_client: TestClient,
) -> None:
    pushup_id = _exercise_id(seeded_client, "pushup")
    base = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
    for day in (0, 2, 4):
        _log_session(
            seeded_client,
            pushup_id,
            [{"reps": 12, "rpe": 7.0} for _ in range(3)],
            started_at=base + timedelta(days=day),
        )

    resp = seeded_client.get("/api/v1/mastery/skill-tree", params={"movement_family": "push"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["movement_family"] == "push"
    assert "push" in body["available_families"]
    assert "pull" in body["available_families"]
    assert "skills" in body["available_families"]

    node_ids = {n["exercise_id"] for n in body["nodes"]}
    assert body["summary"]["total_exercises"] == len(body["nodes"])
    assert body["summary"]["mastered_count"] == 1
    assert all(n["exercise"]["movement_family"] == "push" for n in body["nodes"])
    pushup_node = next(n for n in body["nodes"] if n["exercise_id"] == pushup_id)
    assert pushup_node["status"] == "mastered"

    assert len(body["edges"]) > 0
    for edge in body["edges"]:
        assert edge["from_exercise_id"] in node_ids
        assert edge["to_exercise_id"] in node_ids
        assert edge["relation_type"] in {"progression", "prerequisite", "variation"}

    # Confirm wall-pushup -> incline-pushup progression edge is present
    wall_id = _exercise_id(seeded_client, "wall-pushup")
    incline_id = _exercise_id(seeded_client, "incline-pushup")
    assert any(
        e["from_exercise_id"] == wall_id
        and e["to_exercise_id"] == incline_id
        and e["relation_type"] == "progression"
        for e in body["edges"]
    )

    # Filter by floor-only equipment profile -> zero dangling edges
    floor_profile = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={"name": "Floor Only", "equipment": ["floor"]},
    ).json()
    filtered = seeded_client.get(
        "/api/v1/mastery/skill-tree",
        params={"movement_family": "push", "equipment_profile_id": floor_profile["id"]},
    ).json()
    filtered_ids = {n["exercise_id"] for n in filtered["nodes"]}
    assert len(filtered_ids) < len(node_ids)
    for node in filtered["nodes"]:
        assert set(node["exercise"]["default_equipment"]).issubset({"floor"})
    for edge in filtered["edges"]:
        assert edge["from_exercise_id"] in filtered_ids
        assert edge["to_exercise_id"] in filtered_ids

    assert (
        seeded_client.get(
            "/api/v1/mastery/skill-tree",
            params={"movement_family": "push", "equipment_profile_id": 999999},
        ).status_code
        == 404
    )
