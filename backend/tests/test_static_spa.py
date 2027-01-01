"""Tests for static PWA serving and SPA fallback routing."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def _make_static_dir(tmp_path: Path, *, with_index: bool = True) -> Path:
    static_dir = tmp_path / "static"
    assets_dir = static_dir / "assets"
    assets_dir.mkdir(parents=True)
    media_dir = static_dir / "media" / "poses"
    media_dir.mkdir(parents=True)
    if with_index:
        (static_dir / "index.html").write_text(
            "<!doctype html><html><head><title>Kinesis</title></head><body>app</body></html>",
            encoding="utf-8",
        )
    (assets_dir / "app.js").write_text("console.log('kinesis');", encoding="utf-8")
    (media_dir / "pushup-floor.svg").write_text(
        "<svg xmlns='http://www.w3.org/2000/svg'/>", encoding="utf-8"
    )
    (static_dir / "manifest.webmanifest").write_text('{"name":"Kinesis"}', encoding="utf-8")
    return static_dir


def test_serves_index_and_static_assets(tmp_path: Path) -> None:
    static_dir = _make_static_dir(tmp_path)
    app = create_app(
        Settings(database_url=f"sqlite:///{tmp_path / 't.db'}", static_dir=str(static_dir))
    )
    with TestClient(app) as client:
        root = client.get("/")
        assert root.status_code == 200
        assert "<title>Kinesis</title>" in root.text
        assert root.headers["cache-control"] == "no-cache"

        asset = client.get("/assets/app.js")
        assert asset.status_code == 200
        assert "console.log('kinesis');" in asset.text
        assert asset.headers["cache-control"] == "public, max-age=31536000, immutable"

        media = client.get("/media/poses/pushup-floor.svg")
        assert media.status_code == 200
        assert "<svg" in media.text
        assert media.headers["cache-control"] == "public, max-age=86400"

        manifest = client.get("/manifest.webmanifest")
        assert manifest.status_code == 200
        assert manifest.json() == {"name": "Kinesis"}
        assert manifest.headers["cache-control"] == "no-cache"


def test_spa_fallback_for_client_routes(tmp_path: Path) -> None:
    static_dir = _make_static_dir(tmp_path)
    app = create_app(
        Settings(database_url=f"sqlite:///{tmp_path / 't.db'}", static_dir=str(static_dir))
    )
    with TestClient(app) as client:
        for route in ("/routines/1", "/welcome", "/legal/disclaimer", "/legal/privacy"):
            resp = client.get(route)
            assert resp.status_code == 200
            assert "<title>Kinesis</title>" in resp.text
            assert resp.headers["cache-control"] == "no-cache"


def test_api_routes_not_hijacked_by_spa(tmp_path: Path) -> None:
    static_dir = _make_static_dir(tmp_path)
    app = create_app(
        Settings(database_url=f"sqlite:///{tmp_path / 't.db'}", static_dir=str(static_dir))
    )
    with TestClient(app) as client:
        ok = client.get("/api/v1/health")
        assert ok.status_code == 200
        assert ok.json()["status"] == "ok"

        missing = client.get("/api/v1/does-not-exist")
        assert missing.status_code == 404
        assert missing.json() == {"detail": "Not Found"}

        bare_api = client.get("/api")
        assert bare_api.status_code == 404
        assert bare_api.json() == {"detail": "Not Found"}


def test_path_traversal_blocked(tmp_path: Path) -> None:
    static_dir = _make_static_dir(tmp_path)
    outside = tmp_path / "outside.txt"
    outside.write_text("TOP_SECRET", encoding="utf-8")

    app = create_app(
        Settings(database_url=f"sqlite:///{tmp_path / 't.db'}", static_dir=str(static_dir))
    )
    with TestClient(app) as client:
        resp = client.get("/../outside.txt")
        assert "TOP_SECRET" not in resp.text
        resp_encoded = client.get("/%2e%2e/outside.txt")
        assert "TOP_SECRET" not in resp_encoded.text


def test_missing_static_dir_and_missing_index(tmp_path: Path) -> None:
    missing_app = create_app(
        Settings(
            database_url=f"sqlite:///{tmp_path / 't1.db'}",
            static_dir=str(tmp_path / "nonexistent"),
        )
    )
    with TestClient(missing_app) as client:
        assert client.get("/api/v1/health").status_code == 200
        assert client.get("/").status_code == 404

    no_index_dir = _make_static_dir(tmp_path, with_index=False)
    no_index_app = create_app(
        Settings(
            database_url=f"sqlite:///{tmp_path / 't2.db'}",
            static_dir=str(no_index_dir),
        )
    )
    with TestClient(no_index_app) as client:
        assert client.get("/").status_code == 404
        assert client.get("/assets/app.js").status_code == 200
