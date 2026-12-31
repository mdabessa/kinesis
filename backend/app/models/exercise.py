"""Exercise catalog, media, and progression relation ORM models."""

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import ExerciseOrigin, MeasurementType


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Exercise(Base):
    """Distinct biomechanical movement node in the progression graph."""

    __tablename__ = "exercises"
    __table_args__ = (
        CheckConstraint("difficulty >= 1 AND difficulty <= 10", name="difficulty_range"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    aliases_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    movement_family: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    form_cues_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    measurement_type: Mapped[str] = mapped_column(
        String(32), default=MeasurementType.REPS.value, nullable=False
    )
    default_equipment_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    primary_muscles_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    secondary_muscles_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    joints_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    difficulty: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    mastery_criteria_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    origin: Mapped[str] = mapped_column(
        String(32), default=ExerciseOrigin.SYSTEM.value, index=True, nullable=False
    )
    owner_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    media: Mapped[list["ExerciseMedia"]] = relationship(
        back_populates="exercise",
        cascade="all, delete-orphan",
        order_by="ExerciseMedia.sort_order",
    )
    outgoing_relations: Mapped[list["ExerciseRelation"]] = relationship(
        back_populates="from_exercise",
        foreign_keys="ExerciseRelation.from_exercise_id",
        cascade="all, delete-orphan",
    )
    incoming_relations: Mapped[list["ExerciseRelation"]] = relationship(
        back_populates="to_exercise",
        foreign_keys="ExerciseRelation.to_exercise_id",
        cascade="all, delete-orphan",
    )


class ExerciseMedia(Base):
    """Decoupled media asset or personal reference link for an exercise."""

    __tablename__ = "exercise_media"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    exercise_id: Mapped[int] = mapped_column(
        ForeignKey("exercises.id", ondelete="CASCADE"), index=True, nullable=False
    )
    media_type: Mapped[str] = mapped_column(String(32), nullable=False)
    url_or_path: Mapped[str] = mapped_column(String(500), nullable=False)
    license: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    attribution: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    publishable: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    exercise: Mapped[Exercise] = relationship(back_populates="media")


class ExerciseRelation(Base):
    """Directed edge between two exercises (progression, regression, variation, prerequisite)."""

    __tablename__ = "exercise_relations"
    __table_args__ = (
        UniqueConstraint(
            "from_exercise_id",
            "to_exercise_id",
            "relation_type",
            name="uq_exercise_relations_edge",
        ),
        CheckConstraint("from_exercise_id != to_exercise_id", name="no_self_loop"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    from_exercise_id: Mapped[int] = mapped_column(
        ForeignKey("exercises.id", ondelete="CASCADE"), index=True, nullable=False
    )
    to_exercise_id: Mapped[int] = mapped_column(
        ForeignKey("exercises.id", ondelete="CASCADE"), index=True, nullable=False
    )
    relation_type: Mapped[str] = mapped_column(String(32), nullable=False)

    from_exercise: Mapped[Exercise] = relationship(
        back_populates="outgoing_relations",
        foreign_keys=[from_exercise_id],
    )
    to_exercise: Mapped[Exercise] = relationship(
        back_populates="incoming_relations",
        foreign_keys=[to_exercise_id],
    )
