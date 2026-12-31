"""Tests for the Routines CRUD, ordering, archive, duplicate, and history safety API."""

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.db.seed_user import ensure_default_user
from app.main import create_app
from app.models.workout import SessionExercise, SessionSet, WorkoutSession
from app.services.seed_catalog import seed_database


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


@pytest.fixture
def seeded_client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_url = f"sqlite:///{tmp_path / 'routines_api.db'}"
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


def test_routine_crud_ordering_and_weekday_filter(seeded_client: TestClient) -> None:
    wall_pushup = _exercise_id(seeded_client, "wall-pushup")
    pullup = _exercise_id(seeded_client, "pullup")
    lsit = _exercise_id(seeded_client, "parallettes-l-sit")
    prayer = _exercise_id(seeded_client, "prayer-stretch")
    jump_rope = _exercise_id(seeded_client, "jump-rope-basic-skip")

    # Submit out-of-order sections and duplicate/unsorted weekdays
    resp = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "  Upper Pull & Dips  ",
            "description": "Strength + parallettes L-sit",
            "scheduled_weekdays": [3, 0, 0],
            "exercises": [
                {
                    "exercise_id": prayer,
                    "section": "cooldown",
                    "target_sets": 1,
                    "target_duration_seconds": 60,
                },
                {
                    "exercise_id": lsit,
                    "section": "main",
                    "sort_order": 5,
                    "target_sets": 3,
                    "target_duration_seconds": 20,
                    "target_rest_seconds": 90,
                    "equipment_override": "parallettes",
                },
                {
                    "exercise_id": pullup,
                    "section": "main",
                    "sort_order": 1,
                    "target_sets": 3,
                    "target_reps": 10,
                    "target_weight_kg": 6.0,
                    "target_rest_seconds": 150,
                },
                {
                    "exercise_id": wall_pushup,
                    "section": "warmup",
                    "target_sets": 1,
                    "target_reps": 30,
                },
                {
                    "exercise_id": jump_rope,
                    "section": "warmup",
                    "target_sets": 1,
                    "target_duration_seconds": 1800,
                },
            ],
        },
    )
    assert resp.status_code == 201
    created = resp.json()
    assert created["name"] == "Upper Pull & Dips"
    assert created["scheduled_weekdays"] == [0, 3]
    assert created["exercise_count"] == 5
    assert created["section_counts"] == {"warmup": 2, "main": 2, "cooldown": 1}

    # Verify section ordering (warmup -> main -> cooldown) and normalized sort_order
    order = [(e["section"], e["sort_order"], e["exercise"]["slug"]) for e in created["exercises"]]
    assert order == [
        ("warmup", 0, "wall-pushup"),
        ("warmup", 1, "jump-rope-basic-skip"),
        ("main", 0, "pullup"),
        ("main", 1, "parallettes-l-sit"),
        ("cooldown", 0, "prayer-stretch"),
    ]
    assert created["exercises"][2]["target_weight_kg"] == 6.0
    assert created["exercises"][3]["equipment_override"] == "parallettes"
    assert created["exercises"][1]["target_duration_seconds"] == 1800

    # Weekday filter
    mon = seeded_client.get("/api/v1/routines", params={"weekday": 0}).json()
    assert mon["total"] == 1
    assert mon["items"][0]["id"] == created["id"]

    wed = seeded_client.get("/api/v1/routines", params={"weekday": 2}).json()
    assert wed["total"] == 0

    # GET by ID
    fetched = seeded_client.get(f"/api/v1/routines/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["id"] == created["id"]


def test_routine_section_reorder_archive_and_duplicate(seeded_client: TestClient) -> None:
    pullup = _exercise_id(seeded_client, "pullup")
    dip = _exercise_id(seeded_client, "single-bar-dip")

    created = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "Pull & Bar",
            "scheduled_weekdays": [1],
            "exercises": [
                {"exercise_id": pullup, "section": "main", "target_sets": 3, "target_reps": 8},
                {"exercise_id": dip, "section": "main", "target_sets": 3, "target_reps": 15},
            ],
        },
    ).json()
    rid = created["id"]

    # Reorder, update weight, move dip to cooldown, and archive
    patched = seeded_client.patch(
        f"/api/v1/routines/{rid}",
        json={
            "name": "Pull & Bar v2",
            "description": "Updated",
            "scheduled_weekdays": [1, 4],
            "is_archived": True,
            "exercises": [
                {
                    "exercise_id": dip,
                    "section": "cooldown",
                    "target_sets": 2,
                    "target_reps": 20,
                    "target_weight_kg": 12.0,
                },
                {
                    "exercise_id": pullup,
                    "section": "main",
                    "target_sets": 4,
                    "target_reps": 10,
                },
            ],
        },
    )
    assert patched.status_code == 200
    body = patched.json()
    assert body["name"] == "Pull & Bar v2"
    assert body["is_archived"] is True
    assert body["scheduled_weekdays"] == [1, 4]
    assert body["section_counts"] == {"warmup": 0, "main": 1, "cooldown": 1}

    # Hidden by default, visible with include_archived=true
    assert seeded_client.get("/api/v1/routines").json()["total"] == 0
    assert (
        seeded_client.get("/api/v1/routines", params={"include_archived": "true"}).json()["total"]
        == 1
    )

    # Duplicate restores active copy with cloned exercises
    dup_default = seeded_client.post(f"/api/v1/routines/{rid}/duplicate")
    assert dup_default.status_code == 201
    assert dup_default.json()["name"] == "Pull & Bar v2 (Copy)"
    assert dup_default.json()["is_archived"] is False
    assert dup_default.json()["exercise_count"] == 2

    dup_named = seeded_client.post(
        f"/api/v1/routines/{rid}/duplicate",
        json={"name": "  Travel Pull  "},
    )
    assert dup_named.status_code == 201
    assert dup_named.json()["name"] == "Travel Pull"


def test_routine_validation_and_not_found(seeded_client: TestClient) -> None:
    # Invalid weekday
    assert (
        seeded_client.post(
            "/api/v1/routines", json={"name": "Bad", "scheduled_weekdays": [7]}
        ).status_code
        == 422
    )
    assert (
        seeded_client.post(
            "/api/v1/routines", json={"name": "Bad", "scheduled_weekdays": [-1]}
        ).status_code
        == 422
    )
    # Blank name
    assert seeded_client.post("/api/v1/routines", json={"name": "   "}).status_code == 422
    # Unknown exercise ID
    assert (
        seeded_client.post(
            "/api/v1/routines",
            json={
                "name": "Missing Ex",
                "exercises": [{"exercise_id": 999999, "section": "main"}],
            },
        ).status_code
        == 422
    )
    # Invalid PATCH values
    pullup = _exercise_id(seeded_client, "pullup")
    created = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "Valid",
            "exercises": [{"exercise_id": pullup, "section": "main"}],
        },
    ).json()
    rid = created["id"]
    assert seeded_client.patch(f"/api/v1/routines/{rid}", json={"name": "  "}).status_code == 422
    assert (
        seeded_client.patch(
            f"/api/v1/routines/{rid}", json={"scheduled_weekdays": [9]}
        ).status_code
        == 422
    )
    assert (
        seeded_client.patch(
            f"/api/v1/routines/{rid}",
            json={"exercises": [{"exercise_id": 999999, "section": "main"}]},
        ).status_code
        == 422
    )
    assert (
        seeded_client.post(
            f"/api/v1/routines/{rid}/duplicate",
            json={"name": "   "},
        ).status_code
        == 422
    )

    # Not found
    assert seeded_client.get("/api/v1/routines/999999").status_code == 404
    assert seeded_client.patch("/api/v1/routines/999999", json={"name": "Nope"}).status_code == 404
    assert seeded_client.post("/api/v1/routines/999999/duplicate").status_code == 404
    assert seeded_client.delete("/api/v1/routines/999999").status_code == 404


def test_routine_edit_and_delete_preserve_past_sessions(seeded_client: TestClient) -> None:
    pullup = _exercise_id(seeded_client, "pullup")
    chinup = _exercise_id(seeded_client, "chinup")

    routine = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "Pull Day",
            "exercises": [
                {
                    "exercise_id": pullup,
                    "section": "main",
                    "target_sets": 3,
                    "target_reps": 10,
                    "target_weight_kg": 6.0,
                }
            ],
        },
    ).json()
    rid = routine["id"]
    re_id = routine["exercises"][0]["id"]

    # Insert historical session referencing routine and routine_exercise
    session_factory = seeded_client.app.state.session_factory  # type: ignore[attr-defined]
    with session_factory() as db:
        user = ensure_default_user(db, seeded_client.app.state.settings)  # type: ignore[attr-defined]
        sess = WorkoutSession(user_id=user.id, routine_id=rid, name="Pull Day")
        db.add(sess)
        db.flush()
        sess_ex = SessionExercise(
            session_id=sess.id,
            exercise_id=pullup,
            routine_exercise_id=re_id,
            section="main",
            sort_order=0,
        )
        db.add(sess_ex)
        db.flush()
        db.add(SessionSet(session_exercise_id=sess_ex.id, set_order=1, reps=11, weight_kg=6.0))
        db.commit()
        sess_id = sess.id
        sess_ex_id = sess_ex.id

    # Replace routine exercises -> past session exercise & set remain untouched
    patch = seeded_client.patch(
        f"/api/v1/routines/{rid}",
        json={
            "exercises": [
                {"exercise_id": chinup, "section": "main", "target_sets": 4, "target_reps": 8}
            ]
        },
    )
    assert patch.status_code == 200

    with session_factory() as db:
        saved_ex = db.get(SessionExercise, sess_ex_id)
        assert saved_ex is not None
        assert saved_ex.exercise_id == pullup
        assert saved_ex.routine_exercise_id is None
        saved_set = db.scalar(
            select(SessionSet).where(SessionSet.session_exercise_id == sess_ex_id)
        )
        assert saved_set is not None
        assert saved_set.reps == 11
        assert saved_set.weight_kg == 6.0

    # Delete routine -> past session survives with routine_id=None
    assert seeded_client.delete(f"/api/v1/routines/{rid}").status_code == 204
    with session_factory() as db:
        saved_sess = db.get(WorkoutSession, sess_id)
        assert saved_sess is not None
        assert saved_sess.routine_id is None
        saved_set = db.scalar(
            select(SessionSet).where(SessionSet.session_exercise_id == sess_ex_id)
        )
        assert saved_set is not None
        assert saved_set.reps == 11
