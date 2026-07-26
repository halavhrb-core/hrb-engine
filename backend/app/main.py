from fastapi import FastAPI

from app.health import get_health_status
from app.routers import router
from app.smoke import smoke_check

app = FastAPI(
    title="HRB Smart Business House Backend",
    description="Backend API for HRB Smart Business House SaaS",
    version="0.1.0",
)


app.include_router(router)


@app.get("/health")
def health_check():
    return get_health_status()


@app.get("/smoke")
def smoke_test():
    return smoke_check()
