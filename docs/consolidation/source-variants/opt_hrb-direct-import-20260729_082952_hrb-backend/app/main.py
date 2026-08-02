from fastapi import Depends, FastAPI, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.health import get_health_status, get_readiness_status
from app.routers import router
from app.smoke import smoke_check

app = FastAPI(
    title="HRB Smart Business House Backend",
    description="Backend API for HRB Smart Business House SaaS",
    version="0.1.0",
    docs_url="/docs" if settings.development_features_enabled else None,
    redoc_url="/redoc" if settings.development_features_enabled else None,
    openapi_url=(
        "/openapi.json" if settings.development_features_enabled else None
    ),
)


app.include_router(router)


@app.get("/health")
def health_check():
    return get_health_status()


@app.get("/ready")
async def readiness_check(
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    payload, ready = await get_readiness_status(db)
    if not ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return payload


if settings.development_features_enabled:

    @app.get("/smoke")
    def smoke_test():
        return smoke_check()
