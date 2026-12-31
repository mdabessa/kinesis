"""Pydantic schemas for weekly muscle volume and joint/tendon recovery analytics."""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel


class RecoveryStatus(StrEnum):
    """Recovery readiness state for a muscle group or joint."""

    UNTRAINED = "untrained"
    FRESH = "fresh"
    RECOVERING = "recovering"
    CAUTION = "caution"


class MuscleVolumeItem(BaseModel):
    """Weekly set volume and recovery status for a single muscle group."""

    muscle: str
    primary_sets: int
    secondary_sets: int
    effective_sets: float
    sessions_count: int
    last_trained_at: datetime | None
    hours_since_last: float | None
    status: RecoveryStatus
    top_exercises: list[str]


class JointRecoveryItem(BaseModel):
    """Weekly joint/tendon load and recovery status for a single joint."""

    joint: str
    total_sets: int
    high_load_sets: int
    stress_score: float
    sessions_count: int
    last_loaded_at: datetime | None
    hours_since_last: float | None
    status: RecoveryStatus
    top_exercises: list[str]


class RecoveryOverviewSummary(BaseModel):
    """Aggregate overview counts for the selected recovery window."""

    sessions_count: int
    total_sets: int
    active_muscles: int
    active_joints: int
    caution_joints: int
    caution_muscles: int


class WeeklyRecoveryResponse(BaseModel):
    """Full weekly muscle volume and joint/tendon recovery snapshot."""

    window_days: int
    window_start: datetime
    window_end: datetime
    summary: RecoveryOverviewSummary
    alerts: list[str]
    joints: list[JointRecoveryItem]
    muscles: list[MuscleVolumeItem]
