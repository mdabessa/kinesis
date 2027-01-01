"""Multi-user authentication resolution (single-user, Cloudflare Access, OIDC proxy, OIDC)."""

import base64
import hashlib
import json
import re
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Any
from urllib.parse import urlparse

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.seed_user import ensure_default_user
from app.models.enums import AuthMode
from app.models.user import User

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
OidcUserInfoFetcher = Callable[[str, str], dict[str, Any]]

_OIDC_CACHE: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}


class AuthUnauthorizedError(PermissionError):
    """Raised when credentials or identity headers are missing or invalid (HTTP 401)."""


class AuthForbiddenError(PermissionError):
    """Raised when an authenticated identity is not permitted to access this instance (HTTP 403)."""


def clear_oidc_cache() -> None:
    """Clear cached OIDC UserInfo responses (used in tests and key rotations)."""
    _OIDC_CACHE.clear()


def normalize_email(raw: str | None) -> str:
    """Normalize and validate an email identity header/claim."""
    cleaned = (raw or "").strip().lower()
    if not cleaned or len(cleaned) > 255 or not EMAIL_RE.match(cleaned):
        raise AuthUnauthorizedError("Missing or invalid authenticated email identity")
    return cleaned


def derive_display_name(email: str, raw_name: str | None = None) -> str:
    """Derive a human-friendly display name from a header/claim or email local-part."""
    cleaned = (raw_name or "").strip()
    if cleaned:
        return cleaned[:120]
    local_part = email.split("@", 1)[0]
    derived = re.sub(r"[._+-]+", " ", local_part).strip().title()
    return (derived or "Athlete")[:120]


def check_allowed_email(email: str, settings: Settings) -> None:
    """Enforce optional KINESIS_ALLOWED_EMAILS allowlist."""
    allowed = settings.parsed_allowed_emails
    if allowed and email not in allowed:
        raise AuthForbiddenError("Account is not authorized to access this instance")


def _decode_jwt_payload(token: str) -> dict[str, Any]:
    """Decode the JSON payload segment of a compact JWS/JWT without external dependencies."""
    parts = token.strip().split(".")
    if len(parts) != 3 or not parts[1]:
        raise AuthUnauthorizedError("Invalid Cloudflare Access JWT assertion")
    padded = parts[1] + "=" * (-len(parts[1]) % 4)
    try:
        raw_bytes = base64.urlsafe_b64decode(padded.encode("ascii"))
        parsed = json.loads(raw_bytes.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise AuthUnauthorizedError("Invalid Cloudflare Access JWT assertion") from exc
    if not isinstance(parsed, dict):
        raise AuthUnauthorizedError("Invalid Cloudflare Access JWT assertion")
    return parsed


def _validate_cf_access_jwt(
    request: Request,
    email: str,
    settings: Settings,
    *,
    now: float | None = None,
) -> None:
    """Verify Cloudflare Access JWT assertion claims when team domain or AUD is configured."""
    expected_aud = settings.cf_access_aud.strip()
    expected_team = settings.cf_access_team_domain.strip().lower().rstrip("/")
    if not expected_aud and not expected_team:
        return

    token = request.headers.get("Cf-Access-Jwt-Assertion") or request.cookies.get(
        "CF_Authorization"
    )
    if not token:
        raise AuthUnauthorizedError("Missing Cloudflare Access JWT assertion")

    claims = _decode_jwt_payload(token)
    current_ts = time.time() if now is None else now

    exp = claims.get("exp")
    if not isinstance(exp, int | float) or exp <= current_ts:
        raise AuthUnauthorizedError("Cloudflare Access JWT assertion has expired")

    if expected_aud:
        aud = claims.get("aud")
        aud_matches = (
            (isinstance(aud, str) and aud == expected_aud)
            or (isinstance(aud, list) and expected_aud in aud)
        )
        if not aud_matches:
            raise AuthUnauthorizedError("Cloudflare Access JWT audience mismatch")

    if expected_team:
        expected_iss = (
            expected_team
            if expected_team.startswith("https://")
            else f"https://{expected_team}"
        )
        raw_iss = claims.get("iss")
        iss_normalized = raw_iss.strip().lower().rstrip("/") if isinstance(raw_iss, str) else ""
        if iss_normalized != expected_iss:
            raise AuthUnauthorizedError("Cloudflare Access JWT issuer mismatch")

    jwt_email = claims.get("email")
    if not isinstance(jwt_email, str) or jwt_email.strip().lower() != email:
        raise AuthUnauthorizedError("Cloudflare Access JWT email mismatch")


def _fetch_oidc_userinfo(userinfo_url: str, token: str) -> dict[str, Any]:
    """Fetch OIDC UserInfo claims over HTTP(S) using a Bearer access token."""
    parsed = urlparse(userinfo_url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise AuthUnauthorizedError("Invalid OIDC UserInfo URL configuration")

    req = urllib.request.Request(
        userinfo_url,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:  # noqa: S310
            payload = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ValueError, UnicodeDecodeError) as exc:
        raise AuthUnauthorizedError("OIDC token verification failed") from exc
    if not isinstance(payload, dict):
        raise AuthUnauthorizedError("OIDC UserInfo response was invalid")
    return payload


def _extract_bearer_token(request: Request, settings: Settings) -> str:
    """Extract an OIDC access token from Authorization header or optional cookie."""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    cookie_name = settings.oidc_cookie_name.strip()
    if cookie_name:
        cookie_token = request.cookies.get(cookie_name, "").strip()
        if cookie_token:
            return cookie_token
    raise AuthUnauthorizedError("Missing Bearer access token")


def _resolve_oidc_userinfo(
    request: Request,
    token: str,
    settings: Settings,
) -> dict[str, Any]:
    """Verify an OIDC token against the configured UserInfo endpoint with TTL caching."""
    userinfo_url = settings.oidc_userinfo_url.strip()
    if not userinfo_url:
        raise AuthUnauthorizedError("OIDC UserInfo URL is not configured")

    ttl = max(0, int(settings.oidc_cache_ttl_seconds))
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    cache_key = (userinfo_url, token_hash)
    now = time.monotonic()

    if ttl > 0:
        cached = _OIDC_CACHE.get(cache_key)
        if cached is not None and cached[0] > now:
            return cached[1]

    override_fetcher: OidcUserInfoFetcher | None = getattr(
        request.app.state, "oidc_userinfo_fetcher", None
    )
    fetcher = override_fetcher or _fetch_oidc_userinfo
    payload = fetcher(userinfo_url, token)

    if ttl > 0:
        _OIDC_CACHE[cache_key] = (now + ttl, payload)
    return payload


def get_or_create_user_by_email(db: Session, email: str, display_name: str) -> User:
    """Return existing user for email or JIT-provision a new User row safely."""
    existing = db.scalar(select(User).where(func.lower(User.email) == email))
    if existing is not None:
        return existing

    user = User(email=email, display_name=display_name)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(select(User).where(func.lower(User.email) == email))
        if existing is None:  # pragma: no cover
            raise
        return existing
    db.refresh(user)
    return user


def resolve_request_user(request: Request, db: Session) -> User:
    """Resolve the active User for an incoming FastAPI request based on KINESIS_AUTH_MODE."""
    settings: Settings = request.app.state.settings

    if settings.auth_mode == AuthMode.SINGLE_USER:
        return ensure_default_user(db, settings)

    if settings.auth_mode == AuthMode.CLOUDFLARE_ACCESS:
        email = normalize_email(request.headers.get("Cf-Access-Authenticated-User-Email"))
        _validate_cf_access_jwt(request, email, settings)
        check_allowed_email(email, settings)
        display_name = derive_display_name(
            email, request.headers.get("Cf-Access-Authenticated-User-Name")
        )
        return get_or_create_user_by_email(db, email, display_name)

    if settings.auth_mode == AuthMode.OIDC_PROXY:
        email = normalize_email(request.headers.get(settings.auth_email_header))
        check_allowed_email(email, settings)
        display_name = derive_display_name(
            email, request.headers.get(settings.auth_name_header)
        )
        return get_or_create_user_by_email(db, email, display_name)

    # AuthMode.OIDC
    token = _extract_bearer_token(request, settings)
    claims = _resolve_oidc_userinfo(request, token, settings)
    email = normalize_email(claims.get("email") if isinstance(claims.get("email"), str) else None)
    if settings.oidc_require_verified_email and claims.get("email_verified") is not True:
        raise AuthUnauthorizedError("OIDC email address is not verified")
    check_allowed_email(email, settings)
    raw_name = claims.get("name") or claims.get("preferred_username")
    display_name = derive_display_name(email, raw_name if isinstance(raw_name, str) else None)
    return get_or_create_user_by_email(db, email, display_name)


def update_user_display_name(db: Session, user: User, display_name: str) -> User:
    """Persist an updated display name for the active user."""
    user.display_name = display_name.strip()
    db.commit()
    db.refresh(user)
    return user
