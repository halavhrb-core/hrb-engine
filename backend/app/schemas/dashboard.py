from datetime import datetime

from pydantic import BaseModel

from app.models.shipment import ShipmentStatus


class DashboardMetric(BaseModel):
    total: int
    active: int
    secondary: int


class RecentShipment(BaseModel):
    id: str
    from_location: str | None
    to_location: str | None
    status: ShipmentStatus
    progress: int
    created_at: datetime


class DashboardSummary(BaseModel):
    shipments: DashboardMetric
    fleet: DashboardMetric
    users: DashboardMetric
    recent_shipments: list[RecentShipment]
