"""Tests for publishable media validation, public-mode filtering, and attributions API."""

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.main import create_app
from app.models.enums import MediaType
from app.models.exercise import Exercise, ExerciseMedia
from app.services.seed_catalog import SeedMediaItem, seed_database


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def _make_client(
    tmp_path: Path, name: str, *, public_mode: bool
) -> Generator[TestClient, None, None]:
    db_url = f"sqlite:///{tmp_path / name}"
    command.upgrade(_alembic_config(db_url), "head")
    seed_database(database_url=db_url)
    app = create_app(Settings(env="test", database_url=db_url, public_mode=public_mode))
    with TestClient(app) as client:
        yield client


@pytest.fixture
def personal_client(tmp_path: Path) -> Generator[TestClient, None, None]:
    yield from _make_client(tmp_path, "personal_media.db", public_mode=False)


@pytest.fixture
def public_client(tmp_path: Path) -> Generator[TestClient, None, None]:
    yield from _make_client(tmp_path, "public_media.db", public_mode=True)


def _get_by_slug(client: TestClient, slug: str) -> dict[str, object]:
    resp = client.get("/api/v1/exercises", params={"q": slug, "limit": 50})
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        if item["slug"] == slug:
            return dict(item)
    raise AssertionError(f"Slug '{slug}' not found")


def test_seed_media_item_validation() -> None:
    valid = SeedMediaItem(
        media_type=MediaType.SVG_ANIMATION,
        url_or_path=" /media/poses/pushup-floor.svg ",
        license=" CC0-1.0 ",
        attribution=" Kinesis ",
        publishable=True,
    )
    assert valid.url_or_path == "/media/poses/pushup-floor.svg"
    assert valid.license == "CC0-1.0"
    assert valid.attribution == "Kinesis"

    with pytest.raises(ValidationError, match="url_or_path must not be blank"):
        SeedMediaItem(
            media_type=MediaType.STATIC_IMAGE,
            url_or_path="   ",
            license="CC0-1.0",
            attribution="Kinesis",
        )
    with pytest.raises(ValidationError, match="must be publishable"):
        SeedMediaItem(
            media_type=MediaType.STATIC_IMAGE,
            url_or_path="/media/fallbacks/push.svg",
            license="CC0-1.0",
            attribution="Kinesis",
            publishable=False,
        )
    with pytest.raises(ValidationError, match="youtube_ref"):
        SeedMediaItem(
            media_type=MediaType.YOUTUBE_REF,
            url_or_path="https://youtube.com/watch?v=123",
            license="CC0-1.0",
            attribution="Kinesis",
        )
    with pytest.raises(ValidationError, match="license"):
        SeedMediaItem(
            media_type=MediaType.STATIC_IMAGE,
            url_or_path="/media/fallbacks/push.svg",
            license="   ",
            attribution="Kinesis",
        )
    with pytest.raises(ValidationError, match="attribution"):
        SeedMediaItem(
            media_type=MediaType.STATIC_IMAGE,
            url_or_path="/media/fallbacks/push.svg",
            license="CC0-1.0",
            attribution="   ",
        )


def test_exercise_media_create_validation_and_publishable_filter(
    personal_client: TestClient,
) -> None:
    pushup = _get_by_slug(personal_client, "pushup")
    ex_id = int(pushup["id"])  # type: ignore[arg-type]

    # Reject blank url_or_path
    assert (
        personal_client.post(
            f"/api/v1/exercises/{ex_id}/media",
            json={"media_type": "static_image", "url_or_path": "   "},
        ).status_code
        == 422
    )
    # Reject youtube_ref marked publishable
    assert (
        personal_client.post(
            f"/api/v1/exercises/{ex_id}/media",
            json={
                "media_type": "youtube_ref",
                "url_or_path": "https://youtube.com/watch?v=demo",
                "license": "CC0-1.0",
                "attribution": "Author",
                "publishable": True,
            },
        ).status_code
        == 422
    )
    # Reject publishable without license
    assert (
        personal_client.post(
            f"/api/v1/exercises/{ex_id}/media",
            json={
                "media_type": "static_image",
                "url_or_path": "https://example.invalid/a.png",
                "license": "   ",
                "attribution": "Author",
                "publishable": True,
            },
        ).status_code
        == 422
    )
    # Reject publishable without attribution
    assert (
        personal_client.post(
            f"/api/v1/exercises/{ex_id}/media",
            json={
                "media_type": "static_image",
                "url_or_path": "https://example.invalid/b.png",
                "license": "CC-BY-4.0",
                "attribution": "  ",
                "publishable": True,
            },
        ).status_code
        == 422
    )

    # Insert a personal ref via API and a legacy unattributed publishable row directly in DB
    ref_resp = personal_client.post(
        f"/api/v1/exercises/{ex_id}/media",
        json={
            "media_type": "youtube_ref",
            "url_or_path": "https://youtube.com/watch?v=private",
            "license": "personal_reference",
            "attribution": "Private form check",
            "publishable": False,
        },
    )
    assert ref_resp.status_code == 201

    session_factory = personal_client.app.state.session_factory  # type: ignore[attr-defined]
    with session_factory() as db:
        ex = db.get(Exercise, ex_id)
        assert ex is not None
        db.add(
            ExerciseMedia(
                exercise_id=ex.id,
                media_type="static_image",
                url_or_path="https://example.invalid/legacy-unattributed.png",
                license="CC-BY-4.0",
                attribution="",
                publishable=True,
                sort_order=99,
            )
        )
        db.commit()

    # Personal mode returns all rows
    full = personal_client.get(f"/api/v1/exercises/{ex_id}").json()
    urls_full = {m["url_or_path"] for m in full["media"]}
    assert "https://youtube.com/watch?v=private" in urls_full
    assert "https://example.invalid/legacy-unattributed.png" in urls_full

    # publishable_only=true hides both personal ref and unattributed row
    filtered = personal_client.get(
        f"/api/v1/exercises/{ex_id}", params={"publishable_only": "true"}
    ).json()
    urls_filtered = {m["url_or_path"] for m in filtered["media"]}
    assert "https://youtube.com/watch?v=private" not in urls_filtered
    assert "https://example.invalid/legacy-unattributed.png" not in urls_filtered
    assert len(filtered["media"]) >= 2
    assert all(m["publishable"] is True for m in filtered["media"])

    # Attributions endpoint excludes non-publishable and unattributed rows
    attr_resp = personal_client.get("/api/v1/media/attributions")
    assert attr_resp.status_code == 200
    attr_body = attr_resp.json()
    assert attr_body["public_mode"] is False
    assert attr_body["total_publishable_assets"] > 0
    assert all(item["license"] != "personal_reference" for item in attr_body["items"])
    assert all(
        item["license"].strip() and item["attribution"].strip()
        for item in attr_body["items"]
    )


def test_public_mode_enforces_media_isolation_and_guards(public_client: TestClient) -> None:
    pushup = _get_by_slug(public_client, "pushup")
    pushup_id = int(pushup["id"])  # type: ignore[arg-type]

    # Seed a private personal reference directly into DB
    session_factory = public_client.app.state.session_factory  # type: ignore[attr-defined]
    with session_factory() as db:
        db.add(
            ExerciseMedia(
                exercise_id=pushup_id,
                media_type="youtube_ref",
                url_or_path="https://youtube.com/watch?v=secret",
                license="personal_reference",
                attribution="Hidden in public mode",
                publishable=False,
                sort_order=10,
            )
        )
        db.commit()

    # GET automatically filters non-publishable media in public mode
    detail = public_client.get(f"/api/v1/exercises/{pushup_id}")
    assert detail.status_code == 200
    assert all(
        m["url_or_path"] != "https://youtube.com/watch?v=secret"
        for m in detail.json()["media"]
    )

    # Cannot add or delete media on system exercises in public mode
    assert (
        public_client.post(
            f"/api/v1/exercises/{pushup_id}/media",
            json={
                "media_type": "static_image",
                "url_or_path": "https://example.invalid/sys.png",
                "license": "CC0-1.0",
                "attribution": "Author",
                "publishable": True,
            },
        ).status_code
        == 403
    )
    existing_media_id = detail.json()["media"][0]["id"]
    assert (
        public_client.delete(
            f"/api/v1/exercises/{pushup_id}/media/{existing_media_id}"
        ).status_code
        == 403
    )

    # Cannot create custom exercise with non-publishable personal media
    assert (
        public_client.post(
            "/api/v1/exercises",
            json={
                "name": "Blocked Custom",
                "media": [
                    {
                        "media_type": "youtube_ref",
                        "url_or_path": "https://youtube.com/watch?v=blocked",
                        "publishable": False,
                    }
                ],
            },
        ).status_code
        == 403
    )

    # Can create custom exercise with attributed publishable media
    created_resp = public_client.post(
        "/api/v1/exercises",
        json={
            "name": "Attributed Custom",
            "media": [
                {
                    "media_type": "static_image",
                    "url_or_path": "https://example.invalid/custom.png",
                    "license": "CC-BY-4.0",
                    "attribution": "Jane Doe",
                    "publishable": True,
                }
            ],
        },
    )
    assert created_resp.status_code == 201
    custom_id = created_resp.json()["id"]
    assert len(created_resp.json()["media"]) == 1

    # Cannot attach non-publishable media to owned custom exercise in public mode
    assert (
        public_client.post(
            f"/api/v1/exercises/{custom_id}/media",
            json={
                "media_type": "youtube_ref",
                "url_or_path": "https://youtube.com/watch?v=nope",
                "publishable": False,
            },
        ).status_code
        == 403
    )

    # Can attach and delete publishable attributed media on owned custom exercise
    added = public_client.post(
        f"/api/v1/exercises/{custom_id}/media",
        json={
            "media_type": "svg_animation",
            "url_or_path": "https://example.invalid/custom.svg",
            "license": "CC0-1.0",
            "attribution": "Jane Doe",
            "publishable": True,
        },
    )
    assert added.status_code == 201
    added_id = added.json()["id"]
    del_resp = public_client.delete(f"/api/v1/exercises/{custom_id}/media/{added_id}")
    assert del_resp.status_code == 204

    # Attributions endpoint reports public_mode=True and includes Jane Doe
    attrs = public_client.get("/api/v1/media/attributions")
    assert attrs.status_code == 200
    attr_body = attrs.json()
    assert attr_body["public_mode"] is True
    assert any(
        item["license"] == "CC-BY-4.0" and item["attribution"] == "Jane Doe"
        for item in attr_body["items"]
    )
    assert all(item["attribution"] != "Hidden in public mode" for item in attr_body["items"])

    # Backup export omits non-publishable media in public mode
    exported = public_client.get("/api/v1/backup/export")
    assert exported.status_code == 200
    exported_payload = exported.json()
    for ex_item in exported_payload["exercises"]:
        assert all(m["publishable"] is True for m in ex_item["media"])
        assert all(
            m["url_or_path"] != "https://youtube.com/watch?v=secret"
            for m in ex_item["media"]
        )

    # Backup import skips non-publishable media with a warning in public mode
    import_resp = public_client.post(
        "/api/v1/backup/import",
        json={
            "dry_run": False,
            "payload": {
                "schema_version": 1,
                "app": "Kinesis",
                "exported_at": "2026-12-31T00:00:00Z",
                "equipment_profiles": [],
                "exercises": [
                    {
                        "slug": "imported-public-check",
                        "name": "Imported Public Check",
                        "origin": "user_custom",
                        "media": [
                            {
                                "media_type": "youtube_ref",
                                "url_or_path": "https://youtube.com/watch?v=skipme",
                                "license": "personal_reference",
                                "attribution": "Skip me",
                                "publishable": False,
                            },
                            {
                                "media_type": "static_image",
                                "url_or_path": "https://example.invalid/keepme.png",
                                "license": "CC0-1.0",
                                "attribution": "Keep Me",
                                "publishable": True,
                            },
                        ],
                    }
                ],
                "relations": [],
                "routines": [],
                "sessions": [],
            },
        },
    )
    assert import_resp.status_code == 200
    report = import_resp.json()
    assert report["media_created"] == 1
    assert report["media_skipped"] == 1
    assert any("Skipped non-publishable media" in w for w in report["warnings"])
