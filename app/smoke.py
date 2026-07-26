from app.api.health import get_health_status


def smoke_check() -> dict:
    health = get_health_status()

    return {
        "status": "ok",
        "checks": {
            "health_service": health["status"] == "ok",
            "backend_service": health["service"] == "hrb-backend",
            "phase": health["phase"] == "Phase 1",
            "section": health["section"] == "Section 3",
        },
    }
