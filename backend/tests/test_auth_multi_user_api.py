"""Tests for multi-user authentication modes, isolation, and shared-catalog protection."""

import base64
import json
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.main import create_app
from app.models.enums import AuthMode
from app.services.auth import AuthUnauthorizedError, _fetch_oidc_userinfo, clear_oidc_cache
from app.services.seed_catalog import seed_database


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def _make_app_db(tmp_path: Path, filename: str, **settings_kwargs: Any) -> TestClient:
    db_url = f"sqlite:///{tmp_path / filename}"
    command.upgrade(_alembic_config(db_url), "head")
    seed_database(database_url=db_url)
    app = create_app(Settings(env="test", database_url=db_url, **settings_kwargs))
    return TestClient(app)


def _encode_jwt(payload: dict[str, Any]) -> str:
    header = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=").decode("ascii")
    body = (
        base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8"))
        .rstrip(b"=")
        .decode("ascii")
    )
    return f"{header}.{body}.sig"


def _get_exercise_id(client: TestClient, slug: str, headers: dict[str, str]) -> int:
    resp = client.get("/api/v1/exercises", params={"q": slug, "limit": 50}, headers=headers)
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        if item["slug"] == slug:
            return int(item["id"])
    raise AssertionError(f"Slug '{slug}' not found")


def test_single_user_auth_me_and_update(tmp_path: Path) -> None:
    with _make_app_db(tmp_path, "single.db", auth_mode=AuthMode.SINGLE_USER) as client:
        me = client.get("/api/v1/auth/me")
        assert me.status_code == 200
        body = me.json()
        assert body["auth_mode"] == "single_user"
        assert body["multi_user"] is False

        patched = client.patch("/api/v1/auth/me", json={"display_name": "  Matheus D.  "})
        assert patched.status_code == 200
        assert patched.json()["display_name"] == "Matheus D."

        assert client.patch("/api/v1/auth/me", json={"display_name": "   "}).status_code == 422


def test_cloudflare_access_isolation_allowlist_and_catalog_guards(tmp_path: Path) -> None:
    with _make_app_db(
        tmp_path,
        "cf_multi.db",
        auth_mode=AuthMode.CLOUDFLARE_ACCESS,
        allowed_emails="alice@example.com, bob@example.com",
    ) as client:
        # Missing / invalid email header -> 401
        assert client.get("/api/v1/auth/me").status_code == 401
        assert (
            client.get(
                "/api/v1/auth/me",
                headers={"Cf-Access-Authenticated-User-Email": "not-an-email"},
            ).status_code
            == 401
        )

        # Unlisted email -> 403
        assert (
            client.get(
                "/api/v1/auth/me",
                headers={"Cf-Access-Authenticated-User-Email": "mallory@example.com"},
            ).status_code
            == 403
        )

        alice = {"Cf-Access-Authenticated-User-Email": "Alice@Example.com"}
        bob = {
            "Cf-Access-Authenticated-User-Email": "bob@example.com",
            "Cf-Access-Authenticated-User-Name": "Bob Trainer",
        }

        me_alice = client.get("/api/v1/auth/me", headers=alice)
        me_bob = client.get("/api/v1/auth/me", headers=bob)
        assert me_alice.status_code == 200
        assert me_bob.status_code == 200
        assert me_alice.json()["email"] == "alice@example.com"
        assert me_alice.json()["display_name"] == "Alice"
        assert me_alice.json()["multi_user"] is True
        assert me_bob.json()["display_name"] == "Bob Trainer"
        assert me_alice.json()["id"] != me_bob.json()["id"]

        # Shared system catalog protection in multi-user mode
        pushup_id = _get_exercise_id(client, "pushup", alice)
        wide_id = _get_exercise_id(client, "wide-pushup", alice)
        assert (
            client.post(
                f"/api/v1/exercises/{pushup_id}/media",
                headers=alice,
                json={"media_type": "youtube_ref", "url_or_path": "https://youtu.be/1"},
            ).status_code
            == 403
        )
        sys_media_id = client.get(
            f"/api/v1/exercises/{pushup_id}", headers=alice
        ).json()["media"][0]["id"]
        assert (
            client.delete(
                f"/api/v1/exercises/{pushup_id}/media/{sys_media_id}", headers=alice
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/v1/exercises/{pushup_id}/relations",
                headers=alice,
                json={"to_exercise_id": wide_id, "relation_type": "variation"},
            ).status_code
            == 403
        )
        sys_rel_id = client.get(
            f"/api/v1/exercises/{pushup_id}/relations", headers=alice
        ).json()["progressions"][0]["id"]
        assert (
            client.delete(
                f"/api/v1/exercises/{pushup_id}/relations/{sys_rel_id}", headers=alice
            ).status_code
            == 403
        )

        # Alice creates equipment profile, custom exercise, routine, and completed session
        prof_a = client.post(
            "/api/v1/equipment-profiles",
            headers=alice,
            json={"name": "Alice Home", "equipment": ["floor", "parallettes"]},
        )
        assert prof_a.status_code == 201
        custom_a = client.post(
            "/api/v1/exercises",
            headers=alice,
            json={"name": "Alice Flow", "slug": "shared-custom-slug"},
        )
        assert custom_a.status_code == 201
        custom_a_id = custom_a.json()["id"]

        routine_a = client.post(
            "/api/v1/routines",
            headers=alice,
            json={
                "name": "Alice Push",
                "exercises": [{"exercise_id": custom_a_id, "target_sets": 2, "target_reps": 8}],
            },
        )
        assert routine_a.status_code == 201
        sess_a = client.post(
            "/api/v1/sessions",
            headers=alice,
            json={"name": "Alice Session", "routine_id": routine_a.json()["id"]},
        )
        assert sess_a.status_code == 201
        sess_a_id = sess_a.json()["id"]
        assert (
            client.post(f"/api/v1/sessions/{sess_a_id}/complete", headers=alice).status_code == 200
        )

        # Bob cannot see or access any of Alice's data
        assert client.get("/api/v1/equipment-profiles", headers=bob).json()["total"] == 0
        assert client.get("/api/v1/routines", headers=bob).json()["total"] == 0
        assert client.get("/api/v1/sessions", headers=bob).json()["total"] == 0
        assert client.get(f"/api/v1/exercises/{custom_a_id}", headers=bob).status_code == 404
        assert (
            client.get(f"/api/v1/routines/{routine_a.json()['id']}", headers=bob).status_code == 404
        )
        assert client.get(f"/api/v1/sessions/{sess_a_id}", headers=bob).status_code == 404
        bob_recovery = client.get("/api/v1/recovery/weekly", headers=bob).json()
        assert bob_recovery["summary"]["sessions_count"] == 0
        assert client.get("/api/v1/mastery", headers=bob).json()["summary"]["working_on_count"] == 0

        # Bob imports a backup containing a custom exercise with the SAME slug as Alice's
        alice_backup = client.get("/api/v1/backup/export", headers=alice).json()
        assert len(alice_backup["exercises"]) == 1
        assert alice_backup["exercises"][0]["slug"] == "shared-custom-slug"

        bob_import = client.post(
            "/api/v1/backup/import",
            headers=bob,
            json={"dry_run": False, "payload": alice_backup},
        )
        assert bob_import.status_code == 200
        report = bob_import.json()
        assert report["exercises_created"] == 1
        assert report["routines_created"] == 1
        assert report["sessions_created"] == 1
        assert any("shared-custom-slug-2" in w for w in report["warnings"])

        bob_custom = client.get(
            "/api/v1/exercises", headers=bob, params={"origin": "user_custom"}
        ).json()
        assert bob_custom["total"] == 1
        assert bob_custom["items"][0]["slug"] == "shared-custom-slug-2"

        bob_routine_id = client.get("/api/v1/routines", headers=bob).json()["items"][0]["id"]
        bob_routine_detail = client.get(f"/api/v1/routines/{bob_routine_id}", headers=bob).json()
        assert bob_routine_detail["exercises"][0]["exercise_id"] == bob_custom["items"][0]["id"]


def test_cloudflare_access_jwt_validation(tmp_path: Path) -> None:
    team = "myteam.cloudflareaccess.com"
    aud = "aud-tag-123"
    now = int(time.time())

    with _make_app_db(
        tmp_path,
        "cf_jwt.db",
        auth_mode=AuthMode.CLOUDFLARE_ACCESS,
        cf_access_team_domain=team,
        cf_access_aud=aud,
    ) as client:
        base_headers = {"Cf-Access-Authenticated-User-Email": "alice@example.com"}

        # Missing JWT -> 401
        assert client.get("/api/v1/auth/me", headers=base_headers).status_code == 401

        # Malformed JWT -> 401
        assert (
            client.get(
                "/api/v1/auth/me",
                headers={**base_headers, "Cf-Access-Jwt-Assertion": "bad.jwt"},
            ).status_code
            == 401
        )

        # Expired JWT -> 401
        expired = _encode_jwt(
            {"email": "alice@example.com", "aud": [aud], "iss": f"https://{team}", "exp": now - 10}
        )
        assert (
            client.get(
                "/api/v1/auth/me",
                headers={**base_headers, "Cf-Access-Jwt-Assertion": expired},
            ).status_code
            == 401
        )

        # Wrong AUD -> 401
        wrong_aud = _encode_jwt(
            {
                "email": "alice@example.com",
                "aud": ["other"],
                "iss": f"https://{team}",
                "exp": now + 300,
            }
        )
        assert (
            client.get(
                "/api/v1/auth/me",
                headers={**base_headers, "Cf-Access-Jwt-Assertion": wrong_aud},
            ).status_code
            == 401
        )

        # Wrong ISS -> 401
        wrong_iss = _encode_jwt(
            {
                "email": "alice@example.com",
                "aud": aud,
                "iss": "https://evil.example",
                "exp": now + 300,
            }
        )
        assert (
            client.get(
                "/api/v1/auth/me",
                headers={**base_headers, "Cf-Access-Jwt-Assertion": wrong_iss},
            ).status_code
            == 401
        )

        # Email mismatch -> 401
        wrong_email = _encode_jwt(
            {"email": "bob@example.com", "aud": aud, "iss": f"https://{team}", "exp": now + 300}
        )
        assert (
            client.get(
                "/api/v1/auth/me",
                headers={**base_headers, "Cf-Access-Jwt-Assertion": wrong_email},
            ).status_code
            == 401
        )

        # Valid JWT -> 200
        valid = _encode_jwt(
            {"email": "alice@example.com", "aud": [aud], "iss": f"https://{team}", "exp": now + 300}
        )
        ok = client.get(
            "/api/v1/auth/me",
            headers={**base_headers, "Cf-Access-Jwt-Assertion": valid},
        )
        assert ok.status_code == 200
        assert ok.json()["email"] == "alice@example.com"


def test_oidc_proxy_mode(tmp_path: Path) -> None:
    with _make_app_db(
        tmp_path,
        "oidc_proxy.db",
        auth_mode=AuthMode.OIDC_PROXY,
        auth_email_header="X-Forwarded-Email",
        auth_name_header="X-Forwarded-User",
    ) as client:
        assert client.get("/api/v1/auth/me").status_code == 401

        resp = client.get(
            "/api/v1/auth/me",
            headers={
                "X-Forwarded-Email": "carol.smith@example.com",
                "X-Forwarded-User": "Carol Smith",
            },
        )
        assert resp.status_code == 200
        assert resp.json()["email"] == "carol.smith@example.com"
        assert resp.json()["display_name"] == "Carol Smith"
        assert resp.json()["auth_mode"] == "oidc_proxy"


def test_oidc_bearer_and_cookie_mode_with_cache(tmp_path: Path) -> None:
    clear_oidc_cache()
    calls: list[tuple[str, str]] = []

    def fake_fetcher(url: str, token: str) -> dict[str, Any]:
        calls.append((url, token))
        if token == "good-token":
            return {
                "email": "dana@example.com",
                "email_verified": True,
                "name": "Dana Athlete",
            }
        if token == "unverified-token":
            return {"email": "dana@example.com", "email_verified": False}
        if token == "blocked-token":
            return {"email": "stranger@example.com", "email_verified": True}
        raise AuthUnauthorizedError("Invalid token")

    with _make_app_db(
        tmp_path,
        "oidc.db",
        auth_mode=AuthMode.OIDC,
        oidc_userinfo_url="https://idp.example.com/userinfo",
        oidc_cookie_name="kinesis_oidc",
        allowed_emails="dana@example.com",
    ) as client:
        client.app.state.oidc_userinfo_fetcher = fake_fetcher  # type: ignore[attr-defined]

        # Missing token -> 401 with WWW-Authenticate: Bearer
        missing = client.get("/api/v1/auth/me")
        assert missing.status_code == 401
        assert missing.headers.get("www-authenticate") == "Bearer"

        # Valid Bearer token works and caches UserInfo lookup
        first = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer good-token"})
        second = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer good-token"})
        assert first.status_code == 200
        assert second.status_code == 200
        assert first.json()["display_name"] == "Dana Athlete"
        assert len(calls) == 1

        # Cookie fallback hits cache
        client.cookies.set("kinesis_oidc", "good-token")
        third = client.get("/api/v1/auth/me")
        client.cookies.clear()
        assert third.status_code == 200
        assert len(calls) == 1

        # Unverified email -> 401
        assert (
            client.get(
                "/api/v1/auth/me", headers={"Authorization": "Bearer unverified-token"}
            ).status_code
            == 401
        )

        # Allowlist denial -> 403
        assert (
            client.get(
                "/api/v1/auth/me", headers={"Authorization": "Bearer blocked-token"}
            ).status_code
            == 403
        )

    # Guard against non-HTTP(S) UserInfo URL scheme
    with pytest.raises(AuthUnauthorizedError):
        _fetch_oidc_userinfo("file:///etc/passwd", "tok")

    clear_oidc_cache()
