from sqlalchemy.orm import Session

from app.models.shipment import Shipment, ShipmentStatus
from app.schemas.shipment import ShipmentCreate, ShipmentUpdate


class ShipmentService:
    @staticmethod
    def create(db: Session, data: ShipmentCreate, client_id: str) -> Shipment:
        shipment = Shipment(client_id=client_id, **data.model_dump())
        db.add(shipment)
        db.commit()
        db.refresh(shipment)
        return shipment

    @staticmethod
    def update(db: Session, shipment_id: str, data: ShipmentUpdate) -> Shipment:
        shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        if not shipment:
            raise ValueError("Shipment not found")
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(shipment, key, value)
        db.commit()
        db.refresh(shipment)
        return shipment

    @staticmethod
    def update_progress(db: Session, shipment_id: str, progress: int) -> Shipment:
        shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        if not shipment:
            raise ValueError("Shipment not found")
        shipment.progress = progress
        if progress >= 100:
            shipment.status = ShipmentStatus.DELIVERED
        db.commit()
        db.refresh(shipment)
        return shipment

    @staticmethod
    def update_temperature(db: Session, shipment_id: str, temp: float) -> Shipment:
        shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        if not shipment:
            raise ValueError("Shipment not found")
        shipment.temp_current = temp
        db.commit()
        db.refresh(shipment)
        return shipment
