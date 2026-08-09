import uuid

from sqlalchemy import Column, DateTime, String, func
from sqlalchemy.orm import declarative_base

Base = declarative_base()


class BaseModel(Base):
    """Shared SQLAlchemy base model for all FastAPI/PostgreSQL entities.

    Every persistent backend model should inherit this class so IDs and audit
    timestamps stay consistent across HRB rooms, kernel tables, and future
    integration records.
    """

    __abstract__ = True

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
