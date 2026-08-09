from datetime import datetime, timezone


def get_health_status() -> dict:
    return {
        "status": "ok",
        "service": "hrb-backend",
        "phase": "Phase 1",
        "section": "Section 3",
        "environment": "development",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
