import asyncio

from scripts.apply_migration import apply_migration
from scripts.seed_owner import seed_owner


async def bootstrap_local() -> None:
    await apply_migration()
    await seed_owner()
    print("Local bootstrap completed successfully.")


if __name__ == "__main__":
    asyncio.run(bootstrap_local())
