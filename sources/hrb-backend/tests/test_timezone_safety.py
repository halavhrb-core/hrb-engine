from datetime import timedelta
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock, MagicMock, patch
import uuid

from sqlalchemy import DateTime

from app import crud, models


class TimezoneDefaultTests(TestCase):
    def test_utc_now_is_timezone_aware_utc(self):
        current = models.utc_now()

        self.assertIsNotNone(current.tzinfo)
        self.assertEqual(current.utcoffset(), timedelta(0))

    def test_all_datetime_defaults_are_timezone_aware(self):
        checked = 0
        for table in models.Base.metadata.tables.values():
            for column in table.columns:
                if (
                    isinstance(column.type, DateTime)
                    and column.default is not None
                    and callable(column.default.arg)
                ):
                    generated = column.default.arg(None)
                    self.assertIsNotNone(
                        generated.tzinfo,
                        f"{table.name}.{column.name} returned a naive datetime",
                    )
                    self.assertEqual(
                        generated.utcoffset(),
                        timedelta(0),
                        f"{table.name}.{column.name} is not UTC",
                    )
                    checked += 1

        self.assertGreater(checked, 0)


class ArchiveTimestampTests(IsolatedAsyncioTestCase):
    async def test_archive_uses_one_timezone_aware_utc_timestamp(self):
        record = SimpleNamespace(status="active", archived_at=None, updated_at=None)
        db = MagicMock()
        db.commit = AsyncMock()
        db.refresh = AsyncMock()

        with patch(
            "app.crud.get_by_id",
            new=AsyncMock(return_value=record),
        ):
            result = await crud.archive_record(
                db=db,
                model=models.Tenant,
                record_id=uuid.uuid4(),
                tenant_id=uuid.uuid4(),
            )

        self.assertIs(result, record)
        self.assertEqual(record.status, "archived")
        self.assertIs(record.archived_at, record.updated_at)
        self.assertIsNotNone(record.archived_at.tzinfo)
        self.assertEqual(record.archived_at.utcoffset(), timedelta(0))
        db.commit.assert_awaited_once()
        db.refresh.assert_awaited_once_with(record)
