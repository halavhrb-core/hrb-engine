from fastapi import FastAPI

from app.api.health import router as health_router
from app.api.routers import router
from app.smoke import smoke_check

app = FastAPI(
    title="HRB Smart Business House Backend",
    description="Backend API for HRB Smart Business House SaaS",
    version="0.1.0",
)

app.include_router(health_router)
app.include_router(router)

@app.get("/smoke")
def smoke_test():
    return smoke_check()
