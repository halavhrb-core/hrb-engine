from fastapi import APIRouter

router = APIRouter()


@router.get("/status")
def admin_status():
    return {"status": "ready", "scope": "admin"}
