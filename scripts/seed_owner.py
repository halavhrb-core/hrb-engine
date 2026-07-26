import asyncio
import os

import asyncpg

from app.core.security import get_password_hash

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/hrb",
)

OWNER_TENANT_NAME = os.getenv("OWNER_TENANT_NAME", "HRB Internal Tenant")
OWNER_FULL_NAME = os.getenv("OWNER_FULL_NAME", "HRB Owner")
OWNER_EMAIL = os.getenv("OWNER_EMAIL", "owner@hrb.local")
OWNER_PASSWORD = os.getenv("OWNER_PASSWORD", "ChangeMe123!")


async def seed_owner() -> None:
    connection = await asyncpg.connect(DATABASE_URL)

    try:
        tenant = await connection.fetchrow(
            "SELECT id FROM tenants WHERE name = $1 LIMIT 1",
            OWNER_TENANT_NAME,
        )

        if tenant is None:
            tenant = await connection.fetchrow(
                """
                INSERT INTO tenants (name, legal_name, country_code, status)
                VALUES ($1, $2, $3, $4)
                RETURNING id
                """,
                OWNER_TENANT_NAME,
                OWNER_TENANT_NAME,
                "SA",
                "active",
            )

        tenant_id = tenant["id"]

        user = await connection.fetchrow(
            """
            SELECT id FROM users
            WHERE tenant_id = $1 AND lower(email) = lower($2)
            LIMIT 1
            """,
            tenant_id,
            OWNER_EMAIL,
        )

        if user is None:
            password_hash = get_password_hash(OWNER_PASSWORD)

            user = await connection.fetchrow(
                """
                INSERT INTO users (
                    tenant_id,
                    full_name,
                    email,
                    password_hash,
                    is_owner,
                    mfa_enabled,
                    status
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                RETURNING id
                """,
                tenant_id,
                OWNER_FULL_NAME,
                OWNER_EMAIL,
                password_hash,
                True,
                False,
                "active",
            )

        role = await connection.fetchrow(
            """
            SELECT id FROM roles
            WHERE tenant_id = $1 AND code = $2
            LIMIT 1
            """,
            tenant_id,
            "owner",
        )

        if role is None:
            role = await connection.fetchrow(
                """
                INSERT INTO roles (
                    tenant_id,
                    name,
                    code,
                    description,
                    is_system_role,
                    status
                )
                VALUES ($1, $2, $3, $4, $5, $6)
                RETURNING id
                """,
                tenant_id,
                "Owner",
                "owner",
                "Full owner role for internal MVP",
                True,
                "active",
            )

        await connection.execute(
            """
            INSERT INTO user_roles (
                tenant_id,
                user_id,
                role_id,
                status
            )
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (tenant_id, user_id, role_id) DO NOTHING
            """,
            tenant_id,
            user["id"],
            role["id"],
            "active",
        )

        print("Owner seed completed.")
        print(f"Tenant ID: {tenant_id}")
        print(f"Owner Email: {OWNER_EMAIL}")

    finally:
        await connection.close()


if __name__ == "__main__":
    asyncio.run(seed_owner())
