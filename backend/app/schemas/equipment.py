"""Pydantic schemas and converters for equipment profiles."""

from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.models.equipment import EquipmentProfile


def _normalize_equipment(items: list[str]) -> list[str]:
    return sorted({item.strip().lower() for item in items if item.strip()})


class EquipmentProfileCreate(BaseModel):
    """Payload to create a new equipment profile."""

    name: str = Field(min_length=1, max_length=120)
    equipment: list[str] = Field(default_factory=list)
    is_default: bool = False

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Equipment profile name cannot be blank")
        return cleaned

    @field_validator("equipment")
    @classmethod
    def _clean_equipment(cls, value: list[str]) -> list[str]:
        return _normalize_equipment(value)


class EquipmentProfileUpdate(BaseModel):
    """Partial update payload for an existing equipment profile."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    equipment: list[str] | None = None
    is_default: bool | None = None

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Equipment profile name cannot be blank")
        return cleaned

    @field_validator("equipment")
    @classmethod
    def _clean_equipment(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        return _normalize_equipment(value)


class EquipmentProfileRead(BaseModel):
    """Serialized equipment profile."""

    id: int
    name: str
    equipment: list[str]
    is_default: bool
    created_at: datetime


class EquipmentProfileListResponse(BaseModel):
    """List wrapper for equipment profiles."""

    items: list[EquipmentProfileRead]
    total: int


def equipment_profile_to_read(profile: EquipmentProfile) -> EquipmentProfileRead:
    """Convert an ORM EquipmentProfile into EquipmentProfileRead."""
    return EquipmentProfileRead(
        id=profile.id,
        name=profile.name,
        equipment=sorted(set(profile.equipment_json)),
        is_default=profile.is_default,
        created_at=profile.created_at,
    )
