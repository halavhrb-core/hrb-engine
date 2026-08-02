import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

from app import crud, models


class CrudRowLockTests(unittest.IsolatedAsyncioTestCase):
    async def test_get_by_id_adds_for_update_when_requested(self):
        tenant_id = uuid.uuid4()
        approval_id = uuid.uuid4()
        approval = SimpleNamespace(id=approval_id, tenant_id=tenant_id)
        result = MagicMock()
        result.scalar_one_or_none.return_value = approval
        db = AsyncMock()
        db.execute.return_value = result

        loaded = await crud.get_by_id(
            db=db,
            model=models.Approval,
            record_id=approval_id,
            tenant_id=tenant_id,
            for_update=True,
        )

        self.assertIs(loaded, approval)
        statement = str(db.execute.await_args.args[0])
        self.assertIn("FOR UPDATE", statement)
        self.assertIn("approvals.tenant_id", statement)


if __name__ == "__main__":
    unittest.main()
