"""Validation schemas and idempotent seeding for the calisthenics exercise catalog."""

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.seed_user import ensure_default_user
from app.db.session import create_db_engine, create_session_factory
from app.models.enums import ExerciseOrigin, MeasurementType, MediaType, RelationType
from app.models.exercise import Exercise, ExerciseMedia, ExerciseRelation

DEFAULT_CATALOG_PATH = Path(__file__).resolve().parents[2] / "data" / "seed_catalog.json"


def resolve_default_catalog_path() -> Path:
    """Resolve the seed catalog JSON path from env var, package layout, or cwd."""
    env_path = os.environ.get("KINESIS_SEED_CATALOG_PATH", "").strip()
    if env_path:
        return Path(env_path)
    if DEFAULT_CATALOG_PATH.is_file():
        return DEFAULT_CATALOG_PATH
    return Path.cwd() / "data" / "seed_catalog.json"

SlugStr = Annotated[str, Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", min_length=1, max_length=160)]


class SeedMediaItem(BaseModel):
    """Schema for a seeded media asset attached to a canonical exercise."""

    model_config = ConfigDict(extra="forbid")

    media_type: MediaType
    url_or_path: str = Field(min_length=1, max_length=500)
    license: str = Field(min_length=1, max_length=120)
    attribution: str = Field(min_length=1, max_length=255)
    publishable: bool = True
    sort_order: int = 0

    @model_validator(mode="after")
    def _validate_seed_media_publishable(self) -> "SeedMediaItem":
        self.url_or_path = self.url_or_path.strip()
        self.license = self.license.strip()
        self.attribution = self.attribution.strip()
        if not self.url_or_path:
            raise ValueError("Seed media url_or_path must not be blank")
        if not self.publishable:
            raise ValueError("Seed media must be publishable")
        if self.media_type == MediaType.YOUTUBE_REF:
            raise ValueError("Seed media cannot use youtube_ref")
        if not self.license:
            raise ValueError("Seed media requires a non-empty license")
        if not self.attribution:
            raise ValueError("Seed media requires a non-empty attribution")
        return self


class SeedExerciseItem(BaseModel):
    """Schema for a single canonical exercise in seed_catalog.json."""

    model_config = ConfigDict(extra="forbid")

    slug: SlugStr
    name: str = Field(min_length=1, max_length=200)
    aliases: list[str] = Field(default_factory=list)
    movement_family: str = Field(min_length=1, max_length=80)
    description: str = Field(min_length=1)
    form_cues: list[str] = Field(min_length=1)
    measurement_type: MeasurementType
    default_equipment: list[str] = Field(default_factory=list)
    primary_muscles: list[str] = Field(default_factory=list)
    secondary_muscles: list[str] = Field(default_factory=list)
    joints: list[str] = Field(default_factory=list)
    difficulty: int = Field(ge=1, le=10)
    mastery_criteria: dict[str, int] | None = None
    media: list[SeedMediaItem] = Field(default_factory=list)


class SeedRelationItem(BaseModel):
    """Directed edge between two canonical exercises."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    from_slug: SlugStr = Field(alias="from")
    to_slug: SlugStr = Field(alias="to")
    relation_type: RelationType = Field(alias="type")

    @model_validator(mode="after")
    def _reject_self_loop(self) -> "SeedRelationItem":
        if self.from_slug == self.to_slug:
            raise ValueError(f"Self-loop relation not allowed for '{self.from_slug}'")
        return self


class SeedCatalog(BaseModel):
    """Root schema for the curated seed catalog JSON."""

    model_config = ConfigDict(extra="forbid")

    schema_version: int = Field(ge=1)
    exercises: list[SeedExerciseItem]
    relations: list[SeedRelationItem] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_graph(self) -> "SeedCatalog":
        slugs: set[str] = set()
        for ex in self.exercises:
            if ex.slug in slugs:
                raise ValueError(f"Duplicate exercise slug: '{ex.slug}'")
            slugs.add(ex.slug)

        seen_edges: set[tuple[str, str, str]] = set()
        for rel in self.relations:
            if rel.from_slug not in slugs:
                raise ValueError(f"Unknown relation source slug: '{rel.from_slug}'")
            if rel.to_slug not in slugs:
                raise ValueError(f"Unknown relation target slug: '{rel.to_slug}'")
            edge = (rel.from_slug, rel.to_slug, rel.relation_type.value)
            if edge in seen_edges:
                raise ValueError(f"Duplicate relation edge: {edge}")
            seen_edges.add(edge)

        return self


@dataclass(frozen=True)
class SeedResult:
    """Summary counts from an idempotent catalog seed run."""

    exercises_created: int
    exercises_updated: int
    relations_created: int
    relations_existing: int
    media_created: int = 0
    media_existing: int = 0


def load_seed_catalog(path: Path | None = None) -> SeedCatalog:
    """Load and validate a seed catalog JSON file using UTF-8 encoding."""
    target = path if path is not None else resolve_default_catalog_path()
    raw = json.loads(target.read_text(encoding="utf-8"))
    return SeedCatalog.model_validate(raw)


def _expand_relation_edges(catalog: SeedCatalog) -> list[tuple[str, str, str]]:
    """Expand declared relations, adding inverse regression edges for progressions."""
    edges: dict[tuple[str, str, str], None] = {}
    for rel in catalog.relations:
        edge = (rel.from_slug, rel.to_slug, rel.relation_type.value)
        edges[edge] = None
        if rel.relation_type == RelationType.PROGRESSION:
            inverse = (rel.to_slug, rel.from_slug, RelationType.REGRESSION.value)
            edges[inverse] = None
    return list(edges.keys())


def seed_catalog_in_session(
    db: Session,
    catalog: SeedCatalog | None = None,
    catalog_path: Path = DEFAULT_CATALOG_PATH,
) -> SeedResult:
    """Idempotently upsert system exercises, media, and relation edges in an open session."""
    loaded = catalog if catalog is not None else load_seed_catalog(catalog_path)

    existing_exercises = {
        ex.slug: ex for ex in db.scalars(select(Exercise)).all()
    }
    created = 0
    updated = 0

    for item in loaded.exercises:
        existing = existing_exercises.get(item.slug)
        if existing is None:
            ex = Exercise(
                slug=item.slug,
                name=item.name,
                aliases_json=item.aliases,
                movement_family=item.movement_family,
                description=item.description,
                form_cues_json=item.form_cues,
                measurement_type=item.measurement_type.value,
                default_equipment_json=item.default_equipment,
                primary_muscles_json=item.primary_muscles,
                secondary_muscles_json=item.secondary_muscles,
                joints_json=item.joints,
                difficulty=item.difficulty,
                mastery_criteria_json=item.mastery_criteria,
                origin=ExerciseOrigin.SYSTEM.value,
                owner_user_id=None,
            )
            db.add(ex)
            existing_exercises[item.slug] = ex
            created += 1
        else:
            existing.name = item.name
            existing.aliases_json = item.aliases
            existing.movement_family = item.movement_family
            existing.description = item.description
            existing.form_cues_json = item.form_cues
            existing.measurement_type = item.measurement_type.value
            existing.default_equipment_json = item.default_equipment
            existing.primary_muscles_json = item.primary_muscles
            existing.secondary_muscles_json = item.secondary_muscles
            existing.joints_json = item.joints
            existing.difficulty = item.difficulty
            existing.mastery_criteria_json = item.mastery_criteria
            existing.origin = ExerciseOrigin.SYSTEM.value
            existing.owner_user_id = None
            updated += 1

    db.flush()

    existing_media: dict[tuple[int, str, str], ExerciseMedia] = {
        (m.exercise_id, m.media_type, m.url_or_path): m
        for m in db.scalars(select(ExerciseMedia)).all()
    }
    media_created = 0
    media_existing = 0

    for item in loaded.exercises:
        exercise_id = existing_exercises[item.slug].id
        for media_item in item.media:
            m_key = (exercise_id, media_item.media_type.value, media_item.url_or_path)
            existing_row = existing_media.get(m_key)
            if existing_row is not None:
                existing_row.license = media_item.license
                existing_row.attribution = media_item.attribution
                existing_row.publishable = media_item.publishable
                existing_row.sort_order = media_item.sort_order
                media_existing += 1
            else:
                row = ExerciseMedia(
                    exercise_id=exercise_id,
                    media_type=media_item.media_type.value,
                    url_or_path=media_item.url_or_path,
                    license=media_item.license,
                    attribution=media_item.attribution,
                    publishable=media_item.publishable,
                    sort_order=media_item.sort_order,
                )
                db.add(row)
                existing_media[m_key] = row
                media_created += 1

    existing_edges = {
        (rel.from_exercise_id, rel.to_exercise_id, rel.relation_type)
        for rel in db.scalars(select(ExerciseRelation)).all()
    }
    rels_created = 0
    rels_existing = 0

    for from_slug, to_slug, rel_type in _expand_relation_edges(loaded):
        from_id = existing_exercises[from_slug].id
        to_id = existing_exercises[to_slug].id
        key = (from_id, to_id, rel_type)
        if key in existing_edges:
            rels_existing += 1
        else:
            db.add(
                ExerciseRelation(
                    from_exercise_id=from_id,
                    to_exercise_id=to_id,
                    relation_type=rel_type,
                )
            )
            existing_edges.add(key)
            rels_created += 1

    db.commit()
    return SeedResult(
        exercises_created=created,
        exercises_updated=updated,
        relations_created=rels_created,
        relations_existing=rels_existing,
        media_created=media_created,
        media_existing=media_existing,
    )


def seed_database(
    database_url: str | None = None,
    catalog_path: Path | None = None,
) -> SeedResult:
    """Ensure the default user and seed the curated catalog into the target database."""
    cfg = get_settings()
    url = database_url or cfg.database_url
    target_catalog = catalog_path if catalog_path is not None else resolve_default_catalog_path()
    engine = create_db_engine(url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            ensure_default_user(db, cfg)
            return seed_catalog_in_session(db, catalog_path=target_catalog)
    finally:
        engine.dispose()


def main() -> None:  # pragma: no cover
    """CLI entrypoint: python -m app.services.seed_catalog."""
    result = seed_database()
    print(
        f"Seeded catalog: "
        f"{result.exercises_created} exercises created, "
        f"{result.exercises_updated} updated; "
        f"{result.media_created} media created, "
        f"{result.media_existing} existing; "
        f"{result.relations_created} relations created, "
        f"{result.relations_existing} existing."
    )


if __name__ == "__main__":  # pragma: no cover
    main()
