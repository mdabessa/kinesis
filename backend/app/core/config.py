"""Application configuration loaded from environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

from app.models.enums import AuthMode


class Settings(BaseSettings):
    """Runtime settings for the Kinesis backend API."""

    model_config = SettingsConfigDict(
        env_prefix="KINESIS_",
        env_file=".env",
        extra="ignore",
    )

    app_name: str = "Kinesis"
    app_version: str = "0.1.0"
    env: str = "development"
    debug: bool = False
    database_url: str = "sqlite:///./data/kinesis.db"
    api_v1_prefix: str = "/api/v1"
    static_dir: str | None = None
    log_level: str = "INFO"
    default_user_email: str = "athlete@kinesis.local"
    default_user_name: str = "Athlete"
    public_mode: bool = False
    auth_mode: AuthMode = AuthMode.SINGLE_USER
    allowed_emails: str = ""
    cf_access_team_domain: str = ""
    cf_access_aud: str = ""
    auth_email_header: str = "X-Auth-Request-Email"
    auth_name_header: str = "X-Auth-Request-User"
    oidc_userinfo_url: str = ""
    oidc_cookie_name: str = ""
    oidc_require_verified_email: bool = True
    oidc_cache_ttl_seconds: int = 60

    @property
    def is_multi_user(self) -> bool:
        """Return True when authenticating distinct users instead of the default user."""
        return self.auth_mode != AuthMode.SINGLE_USER

    @property
    def parsed_allowed_emails(self) -> frozenset[str]:
        """Return normalized lowercase email allowlist (empty = allow any authenticated user)."""
        return frozenset(
            item.strip().lower() for item in self.allowed_emails.split(",") if item.strip()
        )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
