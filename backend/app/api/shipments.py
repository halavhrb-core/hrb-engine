from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import UserRole
from app.schemas.shipment import ShipmentCreate, ShipmentOut
from app.services.shipment_service import ShipmentService

router = APIRouter()


@router.post("/", response_model=ShipmentOut)
def create_shipment(
    data: ShipmentCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if current_user.role not in {UserRole.ADMIN, UserRole.CLIENT}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed")
    return ShipmentService.create(db, data, current_user.id)


@router.patch("/{shipment_id}/progress")
def update_progress(
    shipment_id: str,
    progress: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if current_user.role not in {UserRole.ADMIN, UserRole.DRIVER}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed")
    try:
        shipment = ShipmentService.update_progress(db, shipment_id, progress)
        return {"status": "updated", "progress": shipment.progress}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
