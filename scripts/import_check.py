from app.core.config import settings
from app.db.session import Base
from app.main import app


def main() -> None:
    print("HRB import check")
    print(f"App title: {app.title}")
    print(f"Environment: {settings.environment}")
    print(f"Metadata tables: {list(Base.metadata.tables.keys())}")
    print("Core modules imported successfully.")

if __name__ == "__main__":
    main()
