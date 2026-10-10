import unittest
from datetime import datetime, timedelta, timezone
import numpy as np
from store_or_sell import store_or_sell


class StoreOrSellTests(unittest.TestCase):
    def call(self, **changes):
        args = dict(qty_kg=100, price_today=10, price_paths=np.full((120, 30), 12),
                    daily_loss_rate=0.01, storage_cost_per_kg_day=0.01, days=30,
                    evidence_ids=["prices1", "sensor1"],
                    evidence_valid_until=(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),
                    calibration_version="fixture-v1")
        args.update(changes)
        return store_or_sell(**args)

    def test_uses_actual_shape_and_stable_seed(self):
        a=self.call(); b=self.call()
        self.assertEqual(a['scenario_count'],120)
        self.assertEqual(a['p50'],b['p50'])
        self.assertFalse(a['guaranteed_profit'])
        self.assertLessEqual(a['p10'],a['p50']); self.assertLessEqual(a['p50'],a['p90'])

    def test_rejects_missing_stale_and_invalid_inputs(self):
        for change in [dict(evidence_ids=[]),dict(evidence_valid_until="2020-01-01T00:00:00Z"),
                       dict(days=0),dict(days=31),dict(qty_kg=-1),dict(daily_loss_rate=1.2),
                       dict(price_paths=np.full((99,30),12)),dict(price_today=float('nan')),
                       dict(price_paths=np.full((120,30),-1))]:
            with self.subTest(change=change), self.assertRaises(ValueError): self.call(**change)

    def test_zero_loss_and_zero_cost_are_transparent(self):
        result=self.call(daily_loss_rate=0,storage_cost_per_kg_day=0)
        self.assertEqual(result['p50'],200)
        self.assertEqual(result['p_store_better'],1)


if __name__ == '__main__': unittest.main()
