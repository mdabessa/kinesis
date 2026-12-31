"""Idempotent default single-user seeding helper."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import create_db_engine, create_session_factory
from app.models.user import User


def ensure_default_user(db: Session, settings: Settings | None = None) -> User:
    """Return the configured default user, creating it if absent."""
    cfg = settings or get_settings()
    existing = db.scalar(select(User).where(User.email == cfg.default_user_email))
    if existing is not None:
        return existing

    user = User(
        email=cfg.default_user_email,
        display_name=cfg.default_user_name,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def seed_default_user(database_url: str | None = None, settings: Settings | None = None) -> User:
    """Ensure the default single user exists in the target database."""
    cfg = settings or get_settings()
    url = database_url or cfg.database_url
    engine = create_db_engine(url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            return ensure_default_user(db, cfg)
    finally:
        engine.dispose()
