from app.main import app
from app.config import settings
from app.database import Base
from app import (
    auth,
    audit,
    constants,
    crud,
    document_reader,
    document_workflow,
    extraction,
    extraction_workflow,
    guards,
    health,
    intake,
    models,
    rbac,
    risk,
    routers,
    schemas,
    security,
    services,
    storage,
    tenant_security,
)


def main() -> None:
    print("HRB import check")
    print(f"App title: {app.title}")
    print(f"Environment: {settings.environment}")
    print(f"Metadata tables: {list(Base.metadata.tables.keys())}")
    print("Core modules imported successfully.")


if __name__ == "__main__":
    main()
