import asyncio
import os
from pathlib import Path

import asyncpg


DATABASE_URL = os.getenv(
    "SYNC_DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/hrb",
)

MIGRATION_FILE = Path("database/migrations/001_core_mvp_schema.sql")


async def apply_migration() -> None:
    if not MIGRATION_FILE.exists():
        raise FileNotFoundError(f"Migration file not found: {MIGRATION_FILE}")

    sql = MIGRATION_FILE.read_text(encoding="utf-8")

    connection = await asyncpg.connect(DATABASE_URL)

    try:
        await connection.execute(sql)
        print("Migration applied successfully.")
    finally:
        await connection.close()


if __name__ == "__main__":
    asyncio.run(apply_migration())
