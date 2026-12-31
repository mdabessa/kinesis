"""Aggregated API v1 router."""

from fastapi import APIRouter

from app.api.v1 import exercises, health, routines

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(exercises.router)
api_router.include_router(routines.router)
