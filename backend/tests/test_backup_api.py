"""Tests for schema-versioned full JSON backup export and idempotent restore."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.db.seed_user import ensure_default_user
from app.main import create_app
from app.models.equipment import EquipmentProfile
from app.services.seed_catalog import seed_database

CALISTREE_FIXTURE = Path(__file__).resolve().parent / "fixtures" / "calistree_sample.json"


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def _make_seeded_client(tmp_path: Path, name: str) -> TestClient:
    db_url = f"sqlite:///{tmp_path / f'{name}.db'}"
    command.upgrade(_alembic_config(db_url), "head")
    seed_database(database_url=db_url)
    app = create_app(Settings(env="test", database_url=db_url))
    return TestClient(app)


def _ex_id(client: TestClient, slug: str) -> int:
    resp = client.get("/api/v1/exercises", params={"q": slug, "limit": 50})
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        if item["slug"] == slug:
            return int(item["id"])
    raise AssertionError(f"Slug '{slug}' not found")


def test_full_roundtrip_export_to_fresh_db_and_idempotent_reimport(tmp_path: Path) -> None:
    with _make_seeded_client(tmp_path, "source") as src:
        # 1. Equipment profile
        session_factory = src.app.state.session_factory  # type: ignore[attr-defined]
        with session_factory() as db:
            user = ensure_default_user(db, src.app.state.settings)  # type: ignore[attr-defined]
            db.add(
                EquipmentProfile(
                    user_id=user.id,
                    name="Home",
                    equipment_json=["floor", "parallettes"],
                    is_default=True,
                )
            )
            db.commit()

        # 2. Custom UTF-8 exercise + media + personal ref on system exercise + custom relation
        custom_ex = src.post(
            "/api/v1/exercises",
            json={
                "name": "Flexão Paralelas",
                "movement_family": "push",
                "difficulty": 5,
                "default_equipment": ["parallettes"],
                "media": [
                    {
                        "media_type": "svg_animation",
                        "url_or_path": "/media/flexao.svg",
                        "license": "original",
                        "attribution": "Original author",
                        "publishable": True,
                    }
                ],
            },
        ).json()
        pushup_id = _ex_id(src, "pushup")
        archer_id = _ex_id(src, "archer-pushup")
        src.post(
            f"/api/v1/exercises/{pushup_id}/media",
            json={
                "media_type": "youtube_ref",
                "url_or_path": "https://example.invalid/pushup",
                "license": "reference",
                "publishable": False,
            },
        )
        src.post(
            f"/api/v1/exercises/{custom_ex['id']}/relations",
            json={"to_exercise_id": archer_id, "relation_type": "progression"},
        )

        # 3. Calistree synthetic import (creates placeholders + external sessions)
        calistree_data = json.loads(CALISTREE_FIXTURE.read_text(encoding="utf-8"))
        assert (
            src.post(
                "/api/v1/imports/calistree", json={"payload": calistree_data, "dry_run": False}
            ).status_code
            == 200
        )

        # 4. Routine + linked session + ad-hoc session
        routine = src.post(
            "/api/v1/routines",
            json={
                "name": "Push & Skills",
                "scheduled_weekdays": [0, 3],
                "exercises": [
                    {
                        "exercise_id": custom_ex["id"],
                        "section": "main",
                        "target_sets": 3,
                        "target_reps": 10,
                    }
                ],
            },
        ).json()
        src.post(
            "/api/v1/sessions",
            json={
                "routine_id": routine["id"],
                "started_at": "2026-12-30T10:00:00Z",
                "ended_at": "2026-12-30T10:50:00Z",
                "paused_duration_seconds": 120,
                "exercises": [
                    {
                        "exercise_id": custom_ex["id"],
                        "section": "main",
                        "sets": [
                            {
                                "reps": 12,
                                "reps_other_side": 12,
                                "weight_kg": 6.0,
                                "is_eccentric": True,
                            }
                        ],
                    }
                ],
            },
        )
        src.post(
            "/api/v1/sessions",
            json={
                "name": "Quick Mobility",
                "started_at": "2026-12-29T08:00:00Z",
                "ended_at": "2026-12-29T08:20:00Z",
                "exercises": [
                    {
                        "exercise_id": pushup_id,
                        "section": "warmup",
                        "sets": [{"reps": 20}],
                    }
                ],
            },
        )

        # Export JSON & download variant
        dl_resp = src.get("/api/v1/backup/export", params={"download": "true"})
        assert dl_resp.status_code == 200
        assert "kinesis-backup-v1.json" in dl_resp.headers["content-disposition"]
        backup_payload = dl_resp.json()
        assert backup_payload["schema_version"] == 1
        assert len(backup_payload["equipment_profiles"]) == 1
        assert len(backup_payload["routines"]) == 1
        assert len(backup_payload["sessions"]) == 4  # 2 Calistree + 1 routine + 1 ad-hoc

    # Restore into fresh seeded DB B
    with _make_seeded_client(tmp_path, "target") as dst:
        # Dry run writes nothing
        dry = dst.post(
            "/api/v1/backup/import", json={"payload": backup_payload, "dry_run": True}
        ).json()
        assert dry["dry_run"] is True
        assert dry["equipment_profiles_created"] == 1
        assert dry["exercises_created"] == 3  # 1 custom + 2 placeholders
        assert dry["media_created"] == 2
        assert dry["routines_created"] == 1
        assert dry["sessions_created"] == 4
        assert dst.get("/api/v1/sessions").json()["total"] == 0

        # Real import
        applied = dst.post(
            "/api/v1/backup/import", json={"payload": backup_payload, "dry_run": False}
        ).json()
        assert applied["dry_run"] is False
        assert applied["equipment_profiles_created"] == 1
        assert applied["exercises_created"] == 3
        assert applied["media_created"] == 2
        assert applied["relations_created"] == 2  # custom progression + auto inverse regression
        assert applied["routines_created"] == 1
        assert applied["sessions_created"] == 4

        # Verify restored links and metrics
        dst_routines = dst.get("/api/v1/routines").json()["items"]
        assert len(dst_routines) == 1
        dst_routine_id = dst_routines[0]["id"]

        dst_sessions = dst.get("/api/v1/sessions").json()["items"]
        assert len(dst_sessions) == 4
        linked = next(s for s in dst_sessions if s["name"] == "Push & Skills")
        assert linked["routine_id"] == dst_routine_id
        linked_detail = dst.get(f"/api/v1/sessions/{linked['id']}").json()
        restored_set = linked_detail["exercises"][0]["sets"][0]
        assert restored_set["reps_other_side"] == 12
        assert restored_set["weight_kg"] == pytest.approx(6.0)
        assert restored_set["is_eccentric"] is True

        dst_pushup_id = _ex_id(dst, "pushup")
        dst_pushup = dst.get(f"/api/v1/exercises/{dst_pushup_id}").json()
        personal_refs = [m for m in dst_pushup["media"] if m["publishable"] is False]
        seeded_visuals = [m for m in dst_pushup["media"] if m["publishable"] is True]
        assert len(personal_refs) == 1
        assert personal_refs[0]["url_or_path"] == "https://example.invalid/pushup"
        assert len(seeded_visuals) == 2
        # Backup stays lean: only user-owned exercises + system exercises with user-added media
        assert len(backup_payload["exercises"]) == 4

        # Second import is 100% idempotent
        second = dst.post(
            "/api/v1/backup/import", json={"payload": backup_payload, "dry_run": False}
        ).json()
        assert second["equipment_profiles_created"] == 0
        assert second["exercises_created"] == 0
        assert second["media_created"] == 0
        assert second["relations_created"] == 0
        assert second["routines_created"] == 0
        assert second["sessions_created"] == 0
        assert second["sessions_skipped"] == 4


def test_backup_rejects_unsupported_version_and_warns_missing_refs(tmp_path: Path) -> None:
    with _make_seeded_client(tmp_path, "edge") as client:
        bad = client.post(
            "/api/v1/backup/import",
            json={
                "payload": {
                    "schema_version": 99,
                    "exported_at": "2026-12-30T12:00:00Z",
                }
            },
        )
        assert bad.status_code == 422

        missing_refs = client.post(
            "/api/v1/backup/import",
            json={
                "payload": {
                    "schema_version": 1,
                    "exported_at": "2026-12-30T12:00:00Z",
                    "relations": [
                        {"from_slug": "pushup", "to_slug": "pushup", "relation_type": "variation"},
                        {
                            "from_slug": "pushup",
                            "to_slug": "nonexistent-slug",
                            "relation_type": "progression",
                        },
                    ],
                    "routines": [
                        {
                            "name": "Partial Routine",
                            "exercises": [{"exercise_slug": "nonexistent-slug"}],
                        }
                    ],
                    "sessions": [
                        {
                            "name": "Partial Session",
                            "started_at": "2026-12-30T12:00:00Z",
                            "exercises": [{"exercise_slug": "nonexistent-slug"}],
                        }
                    ],
                }
            },
        )
        assert missing_refs.status_code == 200
        report = missing_refs.json()
        assert len(report["warnings"]) == 4
