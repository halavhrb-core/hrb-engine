from typing import Any

from pydantic import BaseModel, Field

from app.models.shipment import ShipmentStatus


class ShipmentCreate(BaseModel):
    from_location: str | None = None
    to_location: str | None = None
    cargo_type: str | None = None
    weight: float | None = None
    eta_minutes: int | None = None
    temp_current: float | None = None
    temp_target_min: float | None = None
    temp_target_max: float | None = None
    driver_id: str | None = None
    vehicle_id: str | None = None
    stages: list[dict[str, Any]] = Field(default_factory=list)


class ShipmentUpdate(BaseModel):
    from_location: str | None = None
    to_location: str | None = None
    cargo_type: str | None = None
    weight: float | None = None
    status: ShipmentStatus | None = None
    progress: int | None = Field(default=None, ge=0, le=100)
    eta_minutes: int | None = None
    temp_current: float | None = None
    temp_target_min: float | None = None
    temp_target_max: float | None = None
    driver_id: str | None = None
    vehicle_id: str | None = None
    stages: list[dict[str, Any]] | None = None


class ShipmentOut(ShipmentCreate):
    id: str
    client_id: str
    status: ShipmentStatus
    progress: int

    model_config = {"from_attributes": True}
