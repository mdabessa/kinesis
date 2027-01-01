"""Tests for the curated calisthenics seed catalog and idempotent seed service."""

from pathlib import Path

import pytest
from pydantic import ValidationError
from sqlalchemy import func, select

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.db.seed_user import ensure_default_user
from app.db.session import create_db_engine, create_session_factory
from app.models import (
    Exercise,
    ExerciseMedia,
    ExerciseOrigin,
    ExerciseRelation,
    MediaType,
    RelationType,
)
from app.services.seed_catalog import (
    DEFAULT_CATALOG_PATH,
    SeedCatalog,
    load_seed_catalog,
    resolve_default_catalog_path,
    seed_catalog_in_session,
    seed_database,
)


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_production_seed_catalog_is_valid_and_complete() -> None:
    catalog = load_seed_catalog()
    assert catalog.schema_version == 1
    assert 100 <= len(catalog.exercises) <= 140
    assert len(catalog.relations) >= 50

    families = {ex.movement_family for ex in catalog.exercises}
    assert families == {"push", "pull", "legs", "core", "skills", "cardio", "mobility"}

    repo_root = Path(__file__).resolve().parents[2]
    public_root = repo_root / "frontend" / "public"

    slugs = {ex.slug for ex in catalog.exercises}
    assert len(slugs) == len(catalog.exercises)
    for ex in catalog.exercises:
        assert ex.description.strip()
        assert len(ex.form_cues) >= 1
        assert len(ex.media) >= 2
        media_types = {m.media_type for m in ex.media}
        assert MediaType.SVG_ANIMATION in media_types
        assert MediaType.STATIC_IMAGE in media_types
        for media_item in ex.media:
            assert media_item.publishable is True
            assert media_item.license.strip()
            assert media_item.attribution.strip()
            assert media_item.url_or_path.startswith("/media/")
            asset_file = public_root / media_item.url_or_path.lstrip("/")
            assert asset_file.is_file(), f"Missing offline SVG asset: {asset_file}"
            raw_svg = asset_file.read_text(encoding="utf-8")
            assert "<svg" in raw_svg and "<script" not in raw_svg.lower()
    for rel in catalog.relations:
        assert rel.from_slug in slugs
        assert rel.to_slug in slugs
        assert rel.from_slug != rel.to_slug


def test_seed_catalog_idempotent_and_creates_inverse_regressions(tmp_path: Path) -> None:
    db_url = f"sqlite:///{tmp_path / 'seed_test.db'}"
    command.upgrade(_alembic_config(db_url), "head")

    catalog = load_seed_catalog()
    expected_media = sum(len(ex.media) for ex in catalog.exercises)

    first = seed_database(database_url=db_url)
    assert first.exercises_created == len(catalog.exercises)
    assert first.exercises_updated == 0
    assert first.media_created == expected_media
    assert first.media_existing == 0
    assert first.relations_created > len(catalog.relations)
    assert first.relations_existing == 0

    # Attach a personal non-publishable YouTube reference to a system exercise;
    # re-seeding must preserve it and never duplicate seeded media.
    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            pushup = db.scalar(select(Exercise).where(Exercise.slug == "pushup"))
            assert pushup is not None
            db.add(
                ExerciseMedia(
                    exercise_id=pushup.id,
                    media_type=MediaType.YOUTUBE_REF.value,
                    url_or_path="https://example.invalid/personal-pushup",
                    license="personal_reference",
                    attribution="My cues",
                    publishable=False,
                    sort_order=99,
                )
            )
            db.commit()
    finally:
        engine.dispose()

    second = seed_database(database_url=db_url)
    assert second.exercises_created == 0
    assert second.exercises_updated == len(catalog.exercises)
    assert second.media_created == 0
    assert second.media_existing == expected_media
    assert second.relations_created == 0
    assert second.relations_existing == first.relations_created

    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            ex_count = db.scalar(select(func.count(Exercise.id)))
            media_count = db.scalar(select(func.count(ExerciseMedia.id)))
            rel_count = db.scalar(select(func.count(ExerciseRelation.id)))
            assert ex_count == len(catalog.exercises)
            assert media_count == expected_media + 1
            assert rel_count == first.relations_created

            pushup = db.scalar(select(Exercise).where(Exercise.slug == "pushup"))
            diamond = db.scalar(select(Exercise).where(Exercise.slug == "diamond-pushup"))
            assert pushup is not None and diamond is not None
            assert pushup.origin == ExerciseOrigin.SYSTEM.value
            assert pushup.owner_user_id is None
            assert len(pushup.media) == 3
            assert any(
                m.media_type == MediaType.YOUTUBE_REF.value and m.publishable is False
                for m in pushup.media
            )

            forward = db.scalar(
                select(ExerciseRelation).where(
                    ExerciseRelation.from_exercise_id == pushup.id,
                    ExerciseRelation.to_exercise_id == diamond.id,
                    ExerciseRelation.relation_type == RelationType.PROGRESSION.value,
                )
            )
            inverse = db.scalar(
                select(ExerciseRelation).where(
                    ExerciseRelation.from_exercise_id == diamond.id,
                    ExerciseRelation.to_exercise_id == pushup.id,
                    ExerciseRelation.relation_type == RelationType.REGRESSION.value,
                )
            )
            assert forward is not None
            assert inverse is not None
    finally:
        engine.dispose()


def test_seed_catalog_utf8_safe(tmp_path: Path) -> None:
    db_url = f"sqlite:///{tmp_path / 'utf8.db'}"
    command.upgrade(_alembic_config(db_url), "head")

    mini_catalog = SeedCatalog.model_validate(
        {
            "schema_version": 1,
            "exercises": [
                {
                    "slug": "flexao-declinada",
                    "name": "Flexão Declinada",
                    "aliases": ["Parallettes Flexão Pegada Ampla Declinad"],
                    "movement_family": "push",
                    "description": "Versão declinada nas paralelas.",
                    "form_cues": ["Mantenha o abdômen firme"],
                    "measurement_type": "reps",
                    "default_equipment": ["parallettes"],
                    "difficulty": 5,
                }
            ],
            "relations": [],
        }
    )

    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            ensure_default_user(db, Settings(database_url=db_url))
            res = seed_catalog_in_session(db, catalog=mini_catalog)
            assert res.exercises_created == 1

            saved = db.scalar(select(Exercise).where(Exercise.slug == "flexao-declinada"))
            assert saved is not None
            assert saved.name == "Flexão Declinada"
            assert saved.aliases_json == ["Parallettes Flexão Pegada Ampla Declinad"]
            assert saved.description == "Versão declinada nas paralelas."
    finally:
        engine.dispose()


def test_seed_catalog_validation_rejects_invalid_graphs() -> None:
    base_ex = {
        "slug": "pushup",
        "name": "Pushup",
        "movement_family": "push",
        "description": "Standard press.",
        "form_cues": ["Keep body straight"],
        "measurement_type": "reps",
        "difficulty": 3,
    }
    second_ex = {**base_ex, "slug": "diamond-pushup", "name": "Diamond Pushup"}

    # Broken source/target slug
    with pytest.raises(ValidationError):
        SeedCatalog.model_validate(
            {
                "schema_version": 1,
                "exercises": [base_ex],
                "relations": [{"from": "pushup", "to": "missing", "type": "progression"}],
            }
        )
    with pytest.raises(ValidationError):
        SeedCatalog.model_validate(
            {
                "schema_version": 1,
                "exercises": [base_ex],
                "relations": [{"from": "missing", "to": "pushup", "type": "progression"}],
            }
        )

    # Self-loop
    with pytest.raises(ValidationError):
        SeedCatalog.model_validate(
            {
                "schema_version": 1,
                "exercises": [base_ex],
                "relations": [{"from": "pushup", "to": "pushup", "type": "progression"}],
            }
        )

    # Duplicate exercise slug
    with pytest.raises(ValidationError):
        SeedCatalog.model_validate(
            {"schema_version": 1, "exercises": [base_ex, base_ex], "relations": []}
        )

    # Duplicate relation edge
    with pytest.raises(ValidationError):
        SeedCatalog.model_validate(
            {
                "schema_version": 1,
                "exercises": [base_ex, second_ex],
                "relations": [
                    {"from": "pushup", "to": "diamond-pushup", "type": "progression"},
                    {"from": "pushup", "to": "diamond-pushup", "type": "progression"},
                ],
            }
        )


def test_resolve_default_catalog_path_env_override(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.delenv("KINESIS_SEED_CATALOG_PATH", raising=False)
    assert resolve_default_catalog_path() == DEFAULT_CATALOG_PATH

    override = tmp_path / "custom_seed.json"
    monkeypatch.setenv("KINESIS_SEED_CATALOG_PATH", str(override))
    assert resolve_default_catalog_path() == override
