"""Health check response schema."""

from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Service and database health status payload."""

    status: Literal["ok", "degraded"]
    app: str
    version: str
    database: Literal["ok", "error"]
    public_mode: bool = False
