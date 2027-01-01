"""Tests for Placeholder Exercise Merge & Cleanup workflow API."""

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
    db_url = f"sqlite:///{tmp_path / 'merge_api.db'}"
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


def _import_placeholder(client: TestClient, name: str, start_ms: int) -> int:
    resp = client.post(
        "/api/v1/imports/calistree",
        json={
            "dry_run": False,
            "payload": {
                "sessions": [
                    {
                        "name": "Import Session",
                        "startingTime": start_ms,
                        "endingTime": start_ms + 1_800_000,
                        "pausedDuration": 0,
                        "sessionContent": [
                            {
                                "exerciseName": name,
                                "notes": "Imported set",
                                "recordedSets": [
                                    {"id": "s1", "reps": 9, "isSkipped": False},
                                ],
                            }
                        ],
                    }
                ]
            },
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["placeholders_created"] == 1

    listed = client.get(
        "/api/v1/exercises",
        params={"q": name, "origin": "imported_placeholder"},
    ).json()
    for item in listed["items"]:
        if item["name"] == name:
            return int(item["id"])
    raise AssertionError(f"Placeholder '{name}' not found")


def test_placeholder_merge_dry_run_commit_and_future_alias_match(
    seeded_client: TestClient,
) -> None:
    chinup_id = _exercise_id(seeded_client, "chinup")
    archer_pull_id = _exercise_id(seeded_client, "archer-pullup")
    placeholder_id = _import_placeholder(seeded_client, "Barra fixa supinada", 1_730_000_000_000)

    # Attach routine exercise
    routine = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "Pull Routine",
            "exercises": [{"exercise_id": placeholder_id, "section": "main", "target_sets": 3}],
        },
    )
    assert routine.status_code == 201
    routine_id = routine.json()["id"]

    # Attach a media reference to placeholder + a duplicate media ref on both
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{placeholder_id}/media",
            json={
                "media_type": "youtube_ref",
                "url_or_path": "https://youtube.com/watch?v=unique-demo",
                "license": "personal_reference",
                "attribution": "Form demo",
                "publishable": False,
            },
        ).status_code
        == 201
    )
    dup_media = {
        "media_type": "youtube_ref",
        "url_or_path": "https://youtube.com/watch?v=dup-demo",
        "license": "personal_reference",
        "attribution": "Dup demo",
        "publishable": False,
    }
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{placeholder_id}/media", json=dup_media
        ).status_code
        == 201
    )
    assert (
        seeded_client.post(f"/api/v1/exercises/{chinup_id}/media", json=dup_media).status_code
        == 201
    )

    # Attach a relation that will become a self-loop on chinup, plus a unique variation edge
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{placeholder_id}/relations",
            json={"to_exercise_id": chinup_id, "relation_type": "variation"},
        ).status_code
        == 201
    )
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{placeholder_id}/relations",
            json={"to_exercise_id": archer_pull_id, "relation_type": "variation"},
        ).status_code
        == 201
    )

    # Dry run leaves placeholder intact
    dry = seeded_client.post(
        f"/api/v1/exercises/{placeholder_id}/merge",
        json={"target_exercise_id": chinup_id, "add_alias": True, "dry_run": True},
    )
    assert dry.status_code == 200
    dry_body = dry.json()
    assert dry_body["dry_run"] is True
    assert dry_body["relinked_session_exercises"] == 1
    assert dry_body["relinked_routine_exercises"] == 1
    assert dry_body["moved_media"] == 1
    assert dry_body["relinked_relations"] == 1
    assert dry_body["dropped_duplicate_relations"] == 1
    assert dry_body["aliases_added"] == ["Barra fixa supinada"]
    assert dry_body["deleted_source"] is False
    assert seeded_client.get(f"/api/v1/exercises/{placeholder_id}").status_code == 200

    # Commit merge
    committed = seeded_client.post(
        f"/api/v1/exercises/{placeholder_id}/merge",
        json={"target_exercise_id": chinup_id, "add_alias": True, "dry_run": False},
    )
    assert committed.status_code == 200
    body = committed.json()
    assert body["dry_run"] is False
    assert body["deleted_source"] is True
    assert "Barra fixa supinada" in body["target_exercise"]["aliases"]

    # Placeholder is deleted
    assert seeded_client.get(f"/api/v1/exercises/{placeholder_id}").status_code == 404

    # History & routine now reference chinup
    hist = seeded_client.get(f"/api/v1/exercises/{chinup_id}/history").json()
    assert hist["total"] == 1
    assert hist["entries"][0]["sets"][0]["reps"] == 9

    updated_routine = seeded_client.get(f"/api/v1/routines/{routine_id}").json()
    assert updated_routine["exercises"][0]["exercise_id"] == chinup_id

    # Unique personal media moved, duplicate dropped, and seeded pose/fallback media preserved
    chinup_detail = seeded_client.get(f"/api/v1/exercises/{chinup_id}").json()
    personal_urls = {
        m["url_or_path"] for m in chinup_detail["media"] if m["media_type"] == "youtube_ref"
    }
    assert personal_urls == {
        "https://youtube.com/watch?v=unique-demo",
        "https://youtube.com/watch?v=dup-demo",
    }
    seeded_types = {
        m["media_type"] for m in chinup_detail["media"] if m["publishable"] is True
    }
    assert {"svg_animation", "static_image"}.issubset(seeded_types)

    # Re-importing the same UTF-8 name now maps automatically via alias (0 new placeholders)
    reimport = seeded_client.post(
        "/api/v1/imports/calistree",
        json={
            "dry_run": False,
            "payload": {
                "sessions": [
                    {
                        "name": "Second Import",
                        "startingTime": 1_730_100_000_000,
                        "endingTime": 1_730_101_800_000,
                        "pausedDuration": 0,
                        "sessionContent": [
                            {
                                "exerciseName": "Barra fixa supinada",
                                "notes": "",
                                "recordedSets": [{"id": "s2", "reps": 10, "isSkipped": False}],
                            }
                        ],
                    }
                ]
            },
        },
    )
    assert reimport.status_code == 200
    assert reimport.json()["placeholders_created"] == 0
    hist2 = seeded_client.get(f"/api/v1/exercises/{chinup_id}/history").json()
    assert hist2["total"] == 2


def test_placeholder_merge_guards_and_no_alias_option(seeded_client: TestClient) -> None:
    chinup_id = _exercise_id(seeded_client, "chinup")
    pullup_id = _exercise_id(seeded_client, "pullup")

    p1 = _import_placeholder(seeded_client, "Temp Pull A", 1_731_000_000_000)
    p2 = _import_placeholder(seeded_client, "Temp Pull B", 1_731_100_000_000)
    custom = seeded_client.post(
        "/api/v1/exercises",
        json={"name": "Custom Pull", "movement_family": "pull", "measurement_type": "reps"},
    ).json()

    # System exercise -> 403
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{pullup_id}/merge",
            json={"target_exercise_id": chinup_id},
        ).status_code
        == 403
    )
    # User custom exercise -> 422
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{custom['id']}/merge",
            json={"target_exercise_id": chinup_id},
        ).status_code
        == 422
    )
    # Self merge -> 422
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{p1}/merge",
            json={"target_exercise_id": p1},
        ).status_code
        == 422
    )
    # Target is another placeholder -> 422
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{p1}/merge",
            json={"target_exercise_id": p2},
        ).status_code
        == 422
    )
    # Unknown source or target -> 404
    assert (
        seeded_client.post(
            "/api/v1/exercises/999999/merge",
            json={"target_exercise_id": chinup_id},
        ).status_code
        == 404
    )
    assert (
        seeded_client.post(
            f"/api/v1/exercises/{p1}/merge",
            json={"target_exercise_id": 999999},
        ).status_code
        == 404
    )

    # add_alias=False preserves original target aliases untouched
    no_alias = seeded_client.post(
        f"/api/v1/exercises/{p1}/merge",
        json={"target_exercise_id": chinup_id, "add_alias": False, "dry_run": False},
    )
    assert no_alias.status_code == 200
    assert no_alias.json()["aliases_added"] == []
    assert "Temp Pull A" not in no_alias.json()["target_exercise"]["aliases"]
