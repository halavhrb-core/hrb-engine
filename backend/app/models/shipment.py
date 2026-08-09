import enum

from sqlalchemy import Column, Enum, Float, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class ShipmentStatus(str, enum.Enum):
    """Lifecycle states for logistics shipments."""

    PENDING = "pending"
    LOADING = "loading"
    IN_TRANSIT = "in_transit"
    DELIVERED = "delivered"
    CANCELLED = "cancelled"


class Shipment(BaseModel):
    """Shipment record for the future FastAPI logistics room."""

    __tablename__ = "shipments"

    client_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    from_location = Column(String(255), nullable=True)
    to_location = Column(String(255), nullable=True)
    cargo_type = Column(String(100), nullable=True)
    weight = Column(Float, nullable=True)
    status = Column(Enum(ShipmentStatus, name="shipment_status"), default=ShipmentStatus.PENDING, nullable=False)
    progress = Column(Integer, default=0, nullable=False)
    eta_minutes = Column(Integer, nullable=True)
    temp_current = Column(Float, nullable=True)
    temp_target_min = Column(Float, nullable=True)
    temp_target_max = Column(Float, nullable=True)
    driver_id = Column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    vehicle_id = Column(String(36), ForeignKey("vehicles.id"), nullable=True, index=True)
    stages = Column(JSON, default=list, nullable=False)

    # Relationships.
    client = relationship("User", foreign_keys=[client_id], back_populates="shipments")
    driver = relationship("User", foreign_keys=[driver_id], back_populates="driver_shipments")
    vehicle = relationship("Vehicle", back_populates="shipments")
