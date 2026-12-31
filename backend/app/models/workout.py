"""Workout session, session exercise, and session set ORM models."""

from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import WorkoutSection
from app.models.exercise import Exercise


def _utcnow() -> datetime:
    return datetime.now(UTC)


class WorkoutSession(Base):
    """Logged workout session instance (linked optionally to a routine template)."""

    __tablename__ = "sessions"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "external_source",
            "external_id",
            name="uq_sessions_user_external",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    routine_id: Mapped[int | None] = mapped_column(
        ForeignKey("routines.id", ondelete="SET NULL"), index=True, nullable=True
    )
    name: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True, nullable=False
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paused_duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    external_source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    external_id: Mapped[str | None] = mapped_column(String(128), nullable=True)

    exercises: Mapped[list["SessionExercise"]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="SessionExercise.sort_order",
    )


class SessionExercise(Base):
    """Exercise performed within a workout session (supports ad-hoc extras)."""

    __tablename__ = "session_exercises"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    exercise_id: Mapped[int] = mapped_column(
        ForeignKey("exercises.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    routine_exercise_id: Mapped[int | None] = mapped_column(
        ForeignKey("routine_exercises.id", ondelete="SET NULL"), nullable=True
    )
    section: Mapped[str] = mapped_column(
        String(32), default=WorkoutSection.MAIN.value, nullable=False
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    session: Mapped[WorkoutSession] = relationship(back_populates="exercises")
    exercise: Mapped[Exercise] = relationship()
    sets: Mapped[list["SessionSet"]] = relationship(
        back_populates="session_exercise",
        cascade="all, delete-orphan",
        order_by="SessionSet.set_order",
    )


class SessionSet(Base):
    """Single logged set supporting reps, holds, unilateral OS metrics, and modifiers."""

    __tablename__ = "session_sets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_exercise_id: Mapped[int] = mapped_column(
        ForeignKey("session_exercises.id", ondelete="CASCADE"), index=True, nullable=False
    )
    set_order: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    reps: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reps_other_side: Mapped[int | None] = mapped_column(Integer, nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    duration_other_side: Mapped[float | None] = mapped_column(Float, nullable=True)
    weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    weight_other_side: Mapped[float | None] = mapped_column(Float, nullable=True)
    length_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    band_assistance: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tempo: Mapped[str | None] = mapped_column(String(32), nullable=True)
    rpe: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_eccentric: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_skipped: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    session_exercise: Mapped[SessionExercise] = relationship(back_populates="sets")
