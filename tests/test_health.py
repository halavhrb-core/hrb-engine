from __future__ import annotations

import unittest

from app.health import get_health_status, get_readiness_status


class ReadyDatabase:
    async def execute(self, statement):
        self.statement = str(statement)
        return 1


class FailedDatabase:
    async def execute(self, statement):
        raise RuntimeError("postgresql://user:secret@database.internal/hrb")


class HealthTests(unittest.IsolatedAsyncioTestCase):
    def test_liveness_does_not_claim_dependency_readiness(self) -> None:
        payload = get_health_status()
        self.assertEqual(payload["status"], "ok")
        self.assertNotIn("checks", payload)

    async def test_readiness_executes_database_probe(self) -> None:
        database = ReadyDatabase()
        payload, ready = await get_readiness_status(database)

        self.assertTrue(ready)
        self.assertEqual(database.statement, "SELECT 1")
        self.assertEqual(payload["checks"]["database"], "ok")

    async def test_readiness_fails_closed_without_leaking_connection_details(
        self,
    ) -> None:
        payload, ready = await get_readiness_status(FailedDatabase())
        rendered = str(payload)

        self.assertFalse(ready)
        self.assertEqual(payload["status"], "degraded")
        self.assertEqual(payload["checks"]["database"], "fail:RuntimeError")
        self.assertNotIn("secret", rendered)
        self.assertNotIn("database.internal", rendered)


if __name__ == "__main__":
    unittest.main()
