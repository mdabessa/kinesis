"""Pydantic schemas for exercise mastery tracking and progression suggestions."""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, Field

from app.models.enums import RelationType
from app.schemas.exercise import ExerciseSummary


class MasteryStatus(StrEnum):
    """Progression readiness state for an exercise node."""

    LOCKED = "locked"
    AVAILABLE = "available"
    WORKING_ON = "working_on"
    MASTERED = "mastered"


class MasteryCriteria(BaseModel):
    """Resolved mastery target and tendon-safety guards for an exercise."""

    target_sets: int = Field(ge=1)
    target_reps: int | None = Field(default=None, ge=1)
    target_duration_seconds: int | None = Field(default=None, ge=1)
    required_sessions: int = Field(ge=1)
    max_rpe: float = Field(ge=1.0, le=10.0)
    tendon_protective: bool
    is_unilateral: bool


class ProgressionSuggestion(BaseModel):
    """Conservative, rule-based suggestion to progress from a mastered exercise."""

    from_exercise: ExerciseSummary
    to_exercise: ExerciseSummary
    qualifying_sessions: int
    required_sessions: int
    max_rpe: float
    tendon_protective: bool
    reason: str
    safety_note: str


class ExerciseMasteryItem(BaseModel):
    """Computed mastery state and coaching guidance for a single exercise."""

    exercise_id: int
    exercise: ExerciseSummary
    status: MasteryStatus
    criteria: MasteryCriteria
    qualifying_sessions: int
    total_sessions: int
    progress_percent: int = Field(ge=0, le=100)
    high_rpe_blocked_sessions: int
    assisted_blocked_sessions: int
    last_qualifying_at: datetime | None
    guidance: str
    suggestion: ProgressionSuggestion | None = None


class MasterySummaryCounts(BaseModel):
    """Aggregate counts by mastery status across the scoped catalog."""

    mastered_count: int
    working_on_count: int
    available_count: int
    locked_count: int
    total_exercises: int


class MasteryOverviewResponse(BaseModel):
    """Overview of exercise mastery states and ready-to-progress suggestions."""

    summary: MasterySummaryCounts
    suggestions: list[ProgressionSuggestion]
    items: list[ExerciseMasteryItem]


class SkillTreeEdge(BaseModel):
    """Directed or variation relation edge inside a skill tree branch."""

    id: int
    from_exercise_id: int
    to_exercise_id: int
    relation_type: RelationType


class SkillTreeResponse(BaseModel):
    """Skill tree subgraph of mastery nodes and relation edges for a movement branch."""

    movement_family: str | None
    available_families: list[str]
    summary: MasterySummaryCounts
    nodes: list[ExerciseMasteryItem]
    edges: list[SkillTreeEdge]
