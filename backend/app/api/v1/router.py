"""Aggregated API v1 router."""

from fastapi import APIRouter

from app.api.v1 import (
    auth,
    backup,
    equipment,
    exercises,
    health,
    imports,
    mastery,
    recovery,
    routines,
    sessions,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(equipment.router)
api_router.include_router(exercises.router)
api_router.include_router(exercises.media_router)
api_router.include_router(mastery.router)
api_router.include_router(mastery.exercise_mastery_router)
api_router.include_router(recovery.router)
api_router.include_router(routines.router)
api_router.include_router(sessions.router)
api_router.include_router(sessions.exercise_history_router)
api_router.include_router(imports.router)
api_router.include_router(backup.router)
