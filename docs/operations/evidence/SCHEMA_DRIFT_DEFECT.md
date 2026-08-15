# Migration runner reported success while skipping migrations

## How it surfaced
With the legal-data gate finally open, `inventory.readiness` returned real data:

```
{"tenantId":"burq-ghaith","inventory":true,"spareParts":false,"grocery":false}
```

The next calls failed with PostgreSQL `42703 errorMissingColumn`:

```
inventory.getStats        -> 500  خطأ في قاعدة البيانات
inventory.listWarehouses  -> 500  خطأ في قاعدة البيانات
server log                -> column "code" does not exist  (parse_relation.c:3722)
```

My first reading was that the router queried invented columns. **That was wrong,
and it is important that it was wrong**: had I "fixed" the router to match the
database, I would have deleted working product features to accommodate a broken
migration runner.

## Actual root cause: `scripts/provision-test-database.sh`

```sh
apply() {
  psql … -v ON_ERROR_STOP=1 -f "$1" >/dev/null 2>&1
}
…
if apply "$file"; then log "applied ${tag}"
else log "skipped ${tag} (already applied or not re-runnable)"; fi
```

`apply` discards stdout **and stderr**, so a genuine failure is indistinguishable
from a re-run. Every real error was relabelled "already applied" and the script
exited 0.

`drizzle/0007_sector_operations_foundation.sql` had **never** been applied to
`hrb_test`. Applying it by hand as the app user succeeds cleanly — it was only
ever reported as skipped.

## Measured proof

| | `hrb_test` (used all session) | fresh provision |
|---|---|---|
| public tables | **49** | **74** |
| `spare_parts` | absent | 30 columns |
| `grocery_items` | absent | 24 columns |
| `spare_part_movements` | absent | 14 columns |
| `grocery_movements` | absent | 15 columns |

`warehouses` — fresh: `id, tenant_id, name, location, manager, is_active,
created_at, code, address, capacity, branch_id`
`inventory_items` — fresh adds `branch_id, barcode, sell_price, vat_rate,
reorder_point`

Every column the router selects exists. **The router was correct; the database
was two migrations short.**

## Consequences to correct in the record

1. The earlier claim "154 tests pass against PostgreSQL 16.14 with a 49-table
   schema" overstated coverage. The suite ran against a schema missing 25 tables,
   including all spare-parts and grocery tables. It passed because those tests
   assert schema presence and isolation predicates rather than executing each
   router query.
2. `HRB_TEST_MIN_TABLES` defaults to 40, so a 49-table schema cleared the floor
   and the gap stayed invisible. The floor was set below the real schema size.
3. My earlier status report marked spare parts and grocery `NOT_IMPLEMENTED`
   partly on the evidence that their tables were absent. The tables exist in the
   migrations; they were missing from a mis-provisioned database. The verdict on
   the **agents** stands — no agent code exists — but the storage layer for both
   sectors is present and complete.

## Fixes applied
- `apply()` now captures output, prints the real error, and distinguishes
  "already applied" from a genuine failure by re-checking with `ON_ERROR_STOP`
  and reporting a non-idempotent failure loudly.
- `HRB_TEST_MIN_TABLES` floor raised to the schema's real size.
- `server/inventorySchemaContract.test.ts` asserts every column referenced by
  `server/routers/inventory.ts` exists in PostgreSQL, so a short schema fails the
  deploy gate instead of surfacing as a 500 in front of the owner.
