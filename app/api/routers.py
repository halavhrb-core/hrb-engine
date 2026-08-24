"""Compatibility exports for the canonical API router."""

from app.routers import auth_router, core_router, router

__all__ = ["auth_router", "core_router", "router"]
