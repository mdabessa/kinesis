"""Application configuration loaded from environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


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


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
