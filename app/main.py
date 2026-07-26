import os
import secrets

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from app.api.health import router as health_router
from app.api.routers import router
from app.smoke import smoke_check

app = FastAPI(
    title="HRB Smart Business House Backend",
    description="Backend API for HRB Smart Business House SaaS",
    version="0.1.0",
    docs_url=None,
    redoc_url=None,
)

# --- Preview gate middleware ---
PREVIEW_USER = os.getenv("PREVIEW_USER", "hrb_reviewer")
PREVIEW_PASS = os.getenv("PREVIEW_PASS", "")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response: Response = await call_next(request)
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    return response


@app.get("/docs")
def protected_docs(request: Request):
    """OpenAPI docs behind token query param."""
    token = request.query_params.get("token", "")
    if not PREVIEW_PASS or not secrets.compare_digest(token, PREVIEW_PASS):
        return JSONResponse(
            status_code=401,
            content={"detail": "Unauthorized - provide ?token=<preview_pass>"},
        )
    from fastapi.openapi.docs import get_swagger_ui_html

    return get_swagger_ui_html(openapi_url="/openapi.json", title="HRB API Docs")


app.include_router(health_router)
app.include_router(router)


@app.get("/smoke")
def smoke_test():
    return smoke_check()
