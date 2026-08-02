from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings


def get_health_status() -> dict[str, str]:
    """Return process liveness without depending on external services."""
    return {
        "status": "ok",
        "service": "hrb-backend",
        "phase": "Phase 1",
        "section": "Section 3",
        "environment": settings.environment,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


async def get_readiness_status(db: AsyncSession) -> tuple[dict, bool]:
    """Verify that the API can reach its required PostgreSQL dependency."""
    try:
        await db.execute(text("SELECT 1"))
    except Exception as exc:
        return (
            {
                "status": "degraded",
                "service": "hrb-backend",
                "checks": {"database": f"fail:{type(exc).__name__}"},
                "environment": settings.environment,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            },
            False,
        )

    return (
        {
            "status": "ok",
            "service": "hrb-backend",
            "checks": {"database": "ok"},
            "environment": settings.environment,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
        True,
    )
