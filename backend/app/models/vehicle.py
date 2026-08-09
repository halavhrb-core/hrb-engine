from sqlalchemy import Boolean, Column, Float, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class Vehicle(BaseModel):
    """Fleet vehicle model for the FastAPI logistics and assets rooms."""

    __tablename__ = "vehicles"

    plate_number = Column(String(20), unique=True, index=True, nullable=False)
    model = Column(String(100), nullable=True)
    year = Column(Integer, nullable=True)
    capacity_kg = Column(Float, nullable=True)
    is_refrigerated = Column(Boolean, default=False, nullable=False)
    owner_id = Column(String(36), ForeignKey("users.id"), nullable=True, index=True)

    # Relationships.
    owner = relationship("User", back_populates="vehicles")
    shipments = relationship("Shipment", back_populates="vehicle")
