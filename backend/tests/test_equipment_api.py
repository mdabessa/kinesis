"""Tests for Equipment Profiles CRUD and catalog/routine filtering."""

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
    db_url = f"sqlite:///{tmp_path / 'equipment_api.db'}"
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


def test_equipment_profile_crud_and_default_exclusivity(seeded_client: TestClient) -> None:
    # Empty initially
    initial = seeded_client.get("/api/v1/equipment-profiles")
    assert initial.status_code == 200
    assert initial.json() == {"items": [], "total": 0}

    # Create Home profile (with whitespace, duplicates, mixed case)
    home_resp = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={
            "name": "  Home  ",
            "equipment": ["Floor", "parallettes", " floor ", "pullup_bar", ""],
            "is_default": True,
        },
    )
    assert home_resp.status_code == 201
    home = home_resp.json()
    assert home["name"] == "Home"
    assert home["equipment"] == ["floor", "parallettes", "pullup_bar"]
    assert home["is_default"] is True

    # Case-insensitive duplicate name rejected
    dup_resp = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={"name": "home", "equipment": ["floor"]},
    )
    assert dup_resp.status_code == 409

    # Blank name rejected
    assert (
        seeded_client.post(
            "/api/v1/equipment-profiles", json={"name": "   ", "equipment": []}
        ).status_code
        == 422
    )

    # Creating another default clears the previous default
    park_resp = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={
            "name": "Park",
            "equipment": ["floor", "pullup_bar", "parallel_bars"],
            "is_default": True,
        },
    )
    assert park_resp.status_code == 201
    park = park_resp.json()
    assert park["is_default"] is True

    listed = seeded_client.get("/api/v1/equipment-profiles").json()
    assert listed["total"] == 2
    assert listed["items"][0]["id"] == park["id"]
    assert listed["items"][0]["is_default"] is True
    assert listed["items"][1]["id"] == home["id"]
    assert listed["items"][1]["is_default"] is False

    # GET single
    fetched = seeded_client.get(f"/api/v1/equipment-profiles/{home['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["name"] == "Home"

    # PATCH updates name, equipment, and switches default back
    patched = seeded_client.patch(
        f"/api/v1/equipment-profiles/{home['id']}",
        json={
            "name": "  Home Gym ",
            "equipment": ["wall", "parallettes", "Wall", "floor"],
            "is_default": True,
        },
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Home Gym"
    assert patched.json()["equipment"] == ["floor", "parallettes", "wall"]
    assert patched.json()["is_default"] is True

    park_after = seeded_client.get(f"/api/v1/equipment-profiles/{park['id']}").json()
    assert park_after["is_default"] is False

    # Rename conflict on PATCH
    assert (
        seeded_client.patch(
            f"/api/v1/equipment-profiles/{home['id']}", json={"name": "PARK"}
        ).status_code
        == 409
    )
    assert (
        seeded_client.patch(
            f"/api/v1/equipment-profiles/{home['id']}", json={"name": "   "}
        ).status_code
        == 422
    )

    # DELETE removes profile
    assert seeded_client.delete(f"/api/v1/equipment-profiles/{park['id']}").status_code == 204
    assert seeded_client.get(f"/api/v1/equipment-profiles/{park['id']}").status_code == 404

    # Not found errors
    assert seeded_client.get("/api/v1/equipment-profiles/999999").status_code == 404
    assert (
        seeded_client.patch("/api/v1/equipment-profiles/999999", json={"name": "X"}).status_code
        == 404
    )
    assert seeded_client.delete("/api/v1/equipment-profiles/999999").status_code == 404


def test_exercise_catalog_filtering_by_equipment_profile(seeded_client: TestClient) -> None:
    # Create a custom exercise with empty default_equipment
    custom_resp = seeded_client.post(
        "/api/v1/exercises",
        json={
            "name": "Shadow Boxing",
            "movement_family": "cardio",
            "measurement_type": "duration_seconds",
            "default_equipment": [],
        },
    )
    assert custom_resp.status_code == 201
    custom_slug = custom_resp.json()["slug"]

    travel = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={"name": "Travel", "equipment": ["floor"]},
    ).json()
    home = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={"name": "Home", "equipment": ["floor", "parallettes", "pullup_bar", "wall"]},
    ).json()

    travel_res = seeded_client.get(
        "/api/v1/exercises", params={"equipment_profile_id": travel["id"], "limit": 200}
    )
    assert travel_res.status_code == 200
    travel_slugs = {item["slug"] for item in travel_res.json()["items"]}
    assert "pushup" in travel_slugs
    assert custom_slug in travel_slugs
    assert "pullup" not in travel_slugs
    assert "decline-pushup" not in travel_slugs  # requires floor + box

    home_res = seeded_client.get(
        "/api/v1/exercises", params={"equipment_profile_id": home["id"], "limit": 200}
    )
    assert home_res.status_code == 200
    home_slugs = {item["slug"] for item in home_res.json()["items"]}
    assert "pushup" in home_slugs
    assert "pullup" in home_slugs
    assert "parallettes-l-sit" in home_slugs
    assert "wall-handstand-pushup" in home_slugs  # requires wall + parallettes
    assert "decline-pushup" not in home_slugs  # still missing box
    assert custom_slug in home_slugs

    assert (
        seeded_client.get("/api/v1/exercises", params={"equipment_profile_id": 999999}).status_code
        == 404
    )


def test_routines_filtering_and_required_equipment(seeded_client: TestClient) -> None:
    pushup = _exercise_id(seeded_client, "pushup")
    lsit = _exercise_id(seeded_client, "parallettes-l-sit")
    pullup = _exercise_id(seeded_client, "pullup")

    travel = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={"name": "Travel", "equipment": ["floor"]},
    ).json()
    home = seeded_client.post(
        "/api/v1/equipment-profiles",
        json={"name": "Home", "equipment": ["floor", "parallettes"]},
    ).json()

    # Routine requiring floor + parallettes
    home_routine = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "Home Core & Push",
            "exercises": [
                {"exercise_id": pushup, "section": "main"},
                {"exercise_id": lsit, "section": "main"},
            ],
        },
    ).json()
    assert home_routine["required_equipment"] == ["floor", "parallettes"]

    # Routine using equipment_override (pullup overridden to rings)
    override_routine = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "Rings Pull",
            "exercises": [
                {
                    "exercise_id": pullup,
                    "section": "main",
                    "equipment_override": "Rings",
                }
            ],
        },
    ).json()
    assert override_routine["required_equipment"] == ["rings"]

    # Floor-only routine
    travel_routine = seeded_client.post(
        "/api/v1/routines",
        json={
            "name": "Hotel Floor",
            "exercises": [{"exercise_id": pushup, "section": "main"}],
        },
    ).json()
    assert travel_routine["required_equipment"] == ["floor"]

    # All routines expose required_equipment in summary
    all_summaries = seeded_client.get("/api/v1/routines").json()["items"]
    by_name = {r["name"]: r["required_equipment"] for r in all_summaries}
    assert by_name["Home Core & Push"] == ["floor", "parallettes"]
    assert by_name["Rings Pull"] == ["rings"]
    assert by_name["Hotel Floor"] == ["floor"]

    # Filter by Travel (floor only)
    travel_list = seeded_client.get(
        "/api/v1/routines", params={"equipment_profile_id": travel["id"]}
    ).json()
    assert [r["name"] for r in travel_list["items"]] == ["Hotel Floor"]

    # Filter by Home (floor + parallettes)
    home_list = seeded_client.get(
        "/api/v1/routines", params={"equipment_profile_id": home["id"]}
    ).json()
    assert [r["name"] for r in home_list["items"]] == ["Home Core & Push", "Hotel Floor"]

    assert (
        seeded_client.get("/api/v1/routines", params={"equipment_profile_id": 999999}).status_code
        == 404
    )
