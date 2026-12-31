"""Tests for the Exercises, Media, and Progression Relations API."""

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.db.seed_user import ensure_default_user
from app.main import create_app
from app.models.routine import Routine, RoutineExercise
from app.services.seed_catalog import seed_database


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


@pytest.fixture
def seeded_client(tmp_path: Path) -> Generator[TestClient, None, None]:
    """Provide a TestClient backed by a migrated and seeded SQLite database."""
    db_url = f"sqlite:///{tmp_path / 'exercises_api.db'}"
    command.upgrade(_alembic_config(db_url), "head")
    seed_database(database_url=db_url)
    app = create_app(Settings(env="test", database_url=db_url))
    with TestClient(app) as client:
        yield client


def _get_by_slug(client: TestClient, slug: str) -> dict[str, object]:
    resp = client.get("/api/v1/exercises", params={"q": slug, "limit": 50})
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        if item["slug"] == slug:
            return dict(item)
    raise AssertionError(f"Slug '{slug}' not found")


def test_list_search_filter_and_pagination(seeded_client: TestClient) -> None:
    all_resp = seeded_client.get("/api/v1/exercises", params={"limit": 10, "offset": 0})
    assert all_resp.status_code == 200
    body = all_resp.json()
    assert body["total"] == 137
    assert len(body["items"]) == 10
    assert body["limit"] == 10
    assert body["offset"] == 0

    page2 = seeded_client.get("/api/v1/exercises", params={"limit": 10, "offset": 10})
    assert page2.status_code == 200
    assert page2.json()["items"][0]["id"] != body["items"][0]["id"]

    # Alias search finds canonical Pullup
    alias_resp = seeded_client.get("/api/v1/exercises", params={"q": "Weighted pullup"})
    assert alias_resp.status_code == 200
    assert any(item["slug"] == "pullup" for item in alias_resp.json()["items"])

    # Family + equipment + difficulty filter
    skills = seeded_client.get(
        "/api/v1/exercises",
        params={
            "movement_family": "skills",
            "equipment": "parallettes",
            "min_difficulty": 5,
            "max_difficulty": 8,
        },
    )
    assert skills.status_code == 200
    slugs = {item["slug"] for item in skills.json()["items"]}
    assert "parallettes-l-sit" in slugs
    assert "tuck-planche" in slugs

    # Measurement type + origin filter
    uni = seeded_client.get(
        "/api/v1/exercises",
        params={"measurement_type": "reps_unilateral", "origin": "system"},
    )
    assert uni.status_code == 200
    assert any(item["slug"] == "archer-pushup" for item in uni.json()["items"])


def test_custom_exercise_crud_and_guards(seeded_client: TestClient) -> None:
    # Create with UTF-8 name -> auto ASCII kebab-case slug
    create_resp = seeded_client.post(
        "/api/v1/exercises",
        json={
            "name": "Parallettes Flexão Pegada Ampla Declinad",
            "movement_family": "push",
            "description": "Wide declined push-up on parallettes.",
            "form_cues": ["Keep body hollow"],
            "measurement_type": "reps",
            "default_equipment": ["parallettes"],
            "difficulty": 5,
            "media": [
                {
                    "media_type": "youtube_ref",
                    "url_or_path": "https://example.invalid/video",
                    "license": "reference",
                    "publishable": False,
                }
            ],
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    ex_id = created["id"]
    assert created["slug"] == "parallettes-flexao-pegada-ampla-declinad"
    assert created["origin"] == "user_custom"
    assert len(created["media"]) == 1

    # Duplicate auto-generated slug appends suffix
    second = seeded_client.post(
        "/api/v1/exercises",
        json={"name": "Parallettes Flexão Pegada Ampla Declinad"},
    )
    assert second.status_code == 201
    assert second.json()["slug"] == "parallettes-flexao-pegada-ampla-declinad-2"

    # Explicit duplicate slug returns 409
    dup_slug = seeded_client.post(
        "/api/v1/exercises",
        json={"name": "Dup", "slug": created["slug"]},
    )
    assert dup_slug.status_code == 409

    # UTF-8 search matches custom exercise
    search = seeded_client.get("/api/v1/exercises", params={"q": "Flexão", "origin": "user_custom"})
    assert search.status_code == 200
    assert search.json()["total"] == 2

    # GET + PATCH
    patch = seeded_client.patch(
        f"/api/v1/exercises/{ex_id}",
        json={"name": "Flexão Declinada Paralelas", "difficulty": 6, "measurement_type": "reps"},
    )
    assert patch.status_code == 200
    assert patch.json()["name"] == "Flexão Declinada Paralelas"
    assert patch.json()["difficulty"] == 6

    # Cannot modify or delete system exercise
    pushup = _get_by_slug(seeded_client, "pushup")
    assert (
        seeded_client.patch(f"/api/v1/exercises/{pushup['id']}", json={"difficulty": 9}).status_code
        == 403
    )
    assert seeded_client.delete(f"/api/v1/exercises/{pushup['id']}").status_code == 403

    # Missing ID returns 404
    assert seeded_client.get("/api/v1/exercises/999999").status_code == 404
    assert (
        seeded_client.patch("/api/v1/exercises/999999", json={"difficulty": 2}).status_code == 404
    )
    assert seeded_client.delete("/api/v1/exercises/999999").status_code == 404

    # Deleting unreferenced custom exercise succeeds
    assert seeded_client.delete(f"/api/v1/exercises/{second.json()['id']}").status_code == 204

    # Deleting exercise referenced by a routine returns 409
    session_factory = seeded_client.app.state.session_factory  # type: ignore[attr-defined]
    with session_factory() as db:
        user = ensure_default_user(db, seeded_client.app.state.settings)  # type: ignore[attr-defined]
        routine = Routine(user_id=user.id, name="Test Routine")
        db.add(routine)
        db.flush()
        db.add(RoutineExercise(routine_id=routine.id, exercise_id=ex_id))
        db.commit()

    assert seeded_client.delete(f"/api/v1/exercises/{ex_id}").status_code == 409


def test_media_attach_and_delete_on_system_exercise(seeded_client: TestClient) -> None:
    pushup = _get_by_slug(seeded_client, "pushup")
    ex_id = pushup["id"]

    add_resp = seeded_client.post(
        f"/api/v1/exercises/{ex_id}/media",
        json={
            "media_type": "youtube_ref",
            "url_or_path": "https://example.invalid/pushup-form",
            "license": "reference",
            "attribution": "Personal ref",
            "publishable": False,
            "sort_order": 0,
        },
    )
    assert add_resp.status_code == 201
    media_id = add_resp.json()["id"]

    detail = seeded_client.get(f"/api/v1/exercises/{ex_id}")
    assert detail.status_code == 200
    assert any(m["id"] == media_id for m in detail.json()["media"])

    assert seeded_client.delete(f"/api/v1/exercises/{ex_id}/media/{media_id}").status_code == 204
    assert seeded_client.delete(f"/api/v1/exercises/{ex_id}/media/{media_id}").status_code == 404
    assert seeded_client.delete(f"/api/v1/exercises/999999/media/{media_id}").status_code == 404
    assert (
        seeded_client.post(
            "/api/v1/exercises/999999/media",
            json={"media_type": "youtube_ref", "url_or_path": "https://example.invalid/x"},
        ).status_code
        == 404
    )


def test_relations_read_create_delete_and_ordering(seeded_client: TestClient) -> None:
    pushup = _get_by_slug(seeded_client, "pushup")
    wide = _get_by_slug(seeded_client, "wide-pushup")
    muscle_up = _get_by_slug(seeded_client, "muscle-up")

    rels = seeded_client.get(f"/api/v1/exercises/{pushup['id']}/relations")
    assert rels.status_code == 200
    data = rels.json()
    assert len(data["regressions"]) >= 1
    assert len(data["progressions"]) >= 2
    assert any(item["exercise"]["slug"] == "wide-pushup" for item in data["variations"])

    # Bidirectional variation lookup
    wide_rels = seeded_client.get(f"/api/v1/exercises/{wide['id']}/relations").json()
    assert any(item["exercise"]["slug"] == "pushup" for item in wide_rels["variations"])

    # Prerequisites lookup (incoming prerequisite edges)
    mu_rels = seeded_client.get(f"/api/v1/exercises/{muscle_up['id']}/relations").json()
    prereq_slugs = {item["exercise"]["slug"] for item in mu_rels["prerequisites"]}
    assert {"pullup", "single-bar-dip"}.issubset(prereq_slugs)

    # Create custom exercises and link progression -> auto inverse regression
    a = seeded_client.post(
        "/api/v1/exercises", json={"name": "Custom Step A", "difficulty": 2}
    ).json()
    b = seeded_client.post(
        "/api/v1/exercises", json={"name": "Custom Step B", "difficulty": 4}
    ).json()

    created_rel = seeded_client.post(
        f"/api/v1/exercises/{a['id']}/relations",
        json={"to_exercise_id": b["id"], "relation_type": "progression"},
    )
    assert created_rel.status_code == 201
    rel_id = created_rel.json()["id"]

    # Auto-created inverse regression exists on B
    b_rels = seeded_client.get(f"/api/v1/exercises/{b['id']}/relations").json()
    assert any(item["exercise"]["id"] == a["id"] for item in b_rels["regressions"])

    # Duplicate, self-loop, and missing target
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{a['id']}/relations",
            json={"to_exercise_id": b["id"], "relation_type": "progression"},
        ).status_code
        == 409
    )
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{a['id']}/relations",
            json={"to_exercise_id": a["id"], "relation_type": "progression"},
        ).status_code
        == 422
    )
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{a['id']}/relations",
            json={"to_exercise_id": 999999, "relation_type": "progression"},
        ).status_code
        == 404
    )
    assert seeded_client.get("/api/v1/exercises/999999/relations").status_code == 404

    # Delete relation
    assert (
        seeded_client.delete(f"/api/v1/exercises/{a['id']}/relations/{rel_id}").status_code == 204
    )
    assert (
        seeded_client.delete(f"/api/v1/exercises/{a['id']}/relations/{rel_id}").status_code == 404
    )
