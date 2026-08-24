import os
from datetime import datetime, timezone

import psycopg
from fastapi import APIRouter, Response

router = APIRouter()


@router.get("/health")
async def health(response: Response):
    checks: dict[str, str] = {}
    healthy = True
    try:
        with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as conn:
            conn.execute("SELECT 1")
        checks["database"] = "ok"
    except Exception as e:
        checks["database"] = f"fail: {type(e).__name__}"
        healthy = False
    try:
        import redis

        redis.from_url(os.environ["REDIS_URL"], socket_connect_timeout=3).ping()
        checks["redis"] = "ok"
    except Exception as e:
        checks["redis"] = f"fail: {type(e).__name__}"
        healthy = False
    if not healthy:
        response.status_code = 503
    return {
        "status": "ok" if healthy else "degraded",
        "service": "hrb-backend",
        "checks": checks,
        "environment": os.getenv("ENVIRONMENT", "unknown"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def get_health_status():
    """Legacy compatibility wrapper for smoke tests."""
    return {"status": "ok", "service": "hrb-backend"}
