import enum

from sqlalchemy import Boolean, Column, Enum, String
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class UserRole(str, enum.Enum):
    ADMIN = "admin"
    MANAGER = "manager"
    DRIVER = "driver"
    CLIENT = "client"


class User(BaseModel):
    """Platform user account for the future FastAPI backend."""

    __tablename__ = "users"

    email = Column(String(255), unique=True, index=True, nullable=False)
    username = Column(String(100), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=True)
    hashed_password = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    is_verified = Column(Boolean, default=False, nullable=False)
    role = Column(Enum(UserRole, name="user_role"), default=UserRole.CLIENT, nullable=False)
    phone = Column(String(20), nullable=True)

    # Relationships for upcoming logistics/fleet models.
    shipments = relationship("Shipment", foreign_keys="Shipment.client_id", back_populates="client")
    driver_shipments = relationship("Shipment", foreign_keys="Shipment.driver_id", back_populates="driver")
    vehicles = relationship("Vehicle", back_populates="owner")
