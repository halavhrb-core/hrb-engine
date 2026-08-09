from sqlalchemy import distinct, func
from sqlalchemy.orm import Session

from app.models.shipment import Shipment, ShipmentStatus
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.schemas.dashboard import DashboardMetric, DashboardSummary, RecentShipment


class DashboardService:
    @staticmethod
    def summary(db: Session) -> DashboardSummary:
        active_statuses = (ShipmentStatus.LOADING, ShipmentStatus.IN_TRANSIT)

        shipments_total = db.query(func.count(Shipment.id)).scalar() or 0
        shipments_active = (
            db.query(func.count(Shipment.id)).filter(Shipment.status.in_(active_statuses)).scalar() or 0
        )
        shipments_delivered = (
            db.query(func.count(Shipment.id)).filter(Shipment.status == ShipmentStatus.DELIVERED).scalar() or 0
        )

        fleet_total = db.query(func.count(Vehicle.id)).scalar() or 0
        fleet_refrigerated = (
            db.query(func.count(Vehicle.id)).filter(Vehicle.is_refrigerated.is_(True)).scalar() or 0
        )
        fleet_in_service = (
            db.query(func.count(distinct(Shipment.vehicle_id)))
            .filter(Shipment.status.in_(active_statuses), Shipment.vehicle_id.is_not(None))
            .scalar()
            or 0
        )

        users_total = db.query(func.count(User.id)).scalar() or 0
        users_active = db.query(func.count(User.id)).filter(User.is_active.is_(True)).scalar() or 0
        drivers = db.query(func.count(User.id)).filter(User.role == UserRole.DRIVER).scalar() or 0

        recent_rows = db.query(Shipment).order_by(Shipment.created_at.desc()).limit(5).all()
        recent_shipments = [
            RecentShipment(
                id=row.id,
                from_location=row.from_location,
                to_location=row.to_location,
                status=row.status,
                progress=row.progress,
                created_at=row.created_at,
            )
            for row in recent_rows
        ]

        return DashboardSummary(
            shipments=DashboardMetric(
                total=shipments_total,
                active=shipments_active,
                secondary=shipments_delivered,
            ),
            fleet=DashboardMetric(
                total=fleet_total,
                active=fleet_in_service,
                secondary=fleet_refrigerated,
            ),
            users=DashboardMetric(total=users_total, active=users_active, secondary=drivers),
            recent_shipments=recent_shipments,
        )
