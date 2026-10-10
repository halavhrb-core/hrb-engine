"""Evidence-bound numerical scenario analysis; not a live price forecaster.

The calling adapter must resolve evidence IDs in the authenticated tenant.
Supply calibrated loss and price paths; this function does not invent either.
"""
from datetime import datetime, timezone
import math
import numpy as np


def store_or_sell(qty_kg, price_today, price_paths, daily_loss_rate,
                  storage_cost_per_kg_day, days, *, evidence_ids,
                  evidence_valid_until, calibration_version, seed=42):
    values = [qty_kg, price_today, daily_loss_rate, storage_cost_per_kg_day]
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in values):
        raise ValueError("FINITE_INPUTS_REQUIRED")
    if qty_kg <= 0 or price_today < 0 or storage_cost_per_kg_day < 0 or not 0 <= daily_loss_rate <= 1:
        raise ValueError("INPUT_RANGE_INVALID")
    if isinstance(days, bool) or not isinstance(days, int) or not 1 <= days <= 365:
        raise ValueError("HORIZON_INVALID")
    if not evidence_ids or any(not isinstance(v, str) or not v for v in evidence_ids) or not calibration_version:
        raise ValueError("EVIDENCE_AND_CALIBRATION_REQUIRED")
    expiry = datetime.fromisoformat(evidence_valid_until.replace("Z", "+00:00"))
    if expiry.tzinfo is None or expiry <= datetime.now(timezone.utc):
        raise ValueError("EVIDENCE_EXPIRED_OR_UNZONED")
    paths = np.asarray(price_paths, dtype=float)
    if paths.ndim != 2 or paths.shape[0] < 100 or paths.shape[1] < days:
        raise ValueError("PRICE_PATH_SHAPE_OR_SAMPLE_SIZE_INVALID")
    if not np.isfinite(paths).all() or (paths < 0).any():
        raise ValueError("PRICE_PATH_VALUES_INVALID")
    n = paths.shape[0]
    rng = np.random.default_rng(seed)
    loss = np.clip(rng.normal(daily_loss_rate, daily_loss_rate * 0.3, n), 0, 1)
    remaining = qty_kg * (1 - loss) ** days
    sell_now = qty_kg * price_today
    delta = remaining * paths[:, days - 1] - qty_kg * storage_cost_per_kg_day * days - sell_now
    return {
        "status": "SCENARIO_ANALYSIS", "sell_now": float(sell_now),
        "p_store_better": float((delta > 0).mean()),
        "p10": float(np.percentile(delta, 10)), "p50": float(np.percentile(delta, 50)),
        "p90": float(np.percentile(delta, 90)), "scenario_count": n, "days": days,
        "evidence_ids": sorted(set(evidence_ids)), "calibration_version": calibration_version,
        "evidence_valid_until": expiry.isoformat(), "seed": seed,
        "guaranteed_profit": False,
    }
