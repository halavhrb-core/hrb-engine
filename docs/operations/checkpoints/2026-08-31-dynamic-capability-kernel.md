# HRB dynamic capability kernel — implementation checkpoint

Recorded: 2026-08-31
Repository: `halavhrb-core/hrb-engine`
Branch: `hrb-phase3-orchestration`
Production target: `https://hrb.it.com` / HRB705
Database: PostgreSQL only

## Status

`BUILT_PENDING_VERIFICATION`

This checkpoint records source work only. It is **not** a production PASS and it is **not** evidence that PostgreSQL migrations have run. HRB705 is undergoing the Namecheap August 22 backup restoration, so no deployment, SSH mutation, DNS change, production migration, or production write was attempted in this work.

The branch started this implementation from the live canonical head `e2c9aac1f64d0ad070a69d60b818438de679bef2` (`feat(owner): unify platform entry in command center`).

## Implemented source

### 1. Opaque dynamic actions and QR-safe payloads

- `server/capabilities/dynamicCapabilityKernel.ts`
  - high-entropy opaque action tokens;
  - human-readable codes with ambiguous characters removed;
  - SHA-256 token/code storage contracts;
  - canonical internal target enforcement under `https://hrb.it.com`;
  - purpose-specific TTL caps;
  - enforced single-use semantics for sensitive handoff purposes;
  - consumability checks;
  - deterministic task blueprints;
  - integer-minor-unit loyalty point calculation and default VIP tiers.
- `drizzle/0055_dynamic_capability_kernel.sql`
  - tenant-bound `dynamic_action_tokens`;
  - append-only `dynamic_action_consumptions`;
  - tenant-bound, active-task deduplication through `capability_tasks`;
  - no raw token or raw human code persisted.
- `server/dynamicActions/routes.ts`
  - anonymous availability check that discloses no tenant/target/purpose;
  - authenticated issue/consume/revoke routes;
  - admin-only issue gate for invite/coupon/referral/loyalty-reward actions;
  - tenant equality enforced during consume/revoke;
  - tamper-evident audit events bound to the tenant;
  - canonical `/a/:token` same-origin action bridge;
  - local QR SVG endpoint; no third-party QR provider receives an action token.

### 2. Private QR generation

- `server/capabilities/qrSvg.ts`
  - internal QR Version 5 / ECC M / byte-mode encoder for canonical HRB action URLs;
  - Reed-Solomon error correction is generated locally;
  - SVG output is self-contained and script-free;
  - fixed capacity is intentionally limited to the opaque HRB action URL shape.
- `server/capabilities/qrSvg.test.ts`
  - includes an independently derived golden matrix digest for a Version 5-M / mask-0 reference vector;
  - source test exists, but no CI/test-execution receipt is claimed yet.

### 3. Dynamic task generation and unified Task Center

- `server/automationTasks/routes.ts`
  - creates task blueprints from supported operational events;
  - active tasks are idempotently deduplicated by tenant/event/entity reference;
  - list and controlled state-transition routes;
  - no delete route;
  - audit events are tenant-bound.
- `client/src/pages/TaskCenter.tsx`
  - retains existing HR approval work;
  - adds generated `capability_tasks` into the same `/tasks` center rather than creating another task product;
  - maps generated work to inventory/accounting/customer/automation views;
  - uses the canonical React Router navigation path.

### 4. Loyalty / VIP points foundation

- `drizzle/0056_loyalty_ledger.sql`
  - tenant-scoped loyalty program configuration;
  - opaque-subject loyalty accounts;
  - append-only points ledger;
  - corrections must be additional ledger entries, not historical mutation;
  - no accounting entry, invoice write, payment charge, or external-provider call.
- `server/loyalty/routes.ts`
  - program read/configuration;
  - default program is `PAUSED`, preventing accidental points activation;
  - idempotent earn/redeem operations with transaction-scoped advisory locking;
  - tenant-bound account lookup;
  - integer point arithmetic;
  - VIP tier derivation from configurable thresholds;
  - audit events bound to the tenant.

### 5. Runtime mounting

`server/_core/index.ts` now mounts:

- dynamic action routes;
- automation task routes;
- loyalty routes;

before the ordinary application/static surfaces and after JSON/cookie parsing.

## Security and isolation invariants

1. A QR code contains only `https://hrb.it.com/a/<opaque-token>`; it does not contain tenant identity, destination, customer identity, or source configuration.
2. Raw token/code values are returned only at issuance and are not persisted; PostgreSQL stores hashes.
3. Action consumption is authenticated and tenant-equal; the resolved destination remains an internal HRB route, so the target route's own RBAC still applies.
4. Coupon/referral/loyalty-reward action issuance requires an admin identity.
5. Generated tasks have no hard-delete route and active duplicates collapse onto one tenant-local task.
6. Loyalty entries are append-only evidence and do not write financial/accounting records.
7. The loyalty program is paused until an administrator explicitly configures and activates it.
8. Generic bearer headers remain stripped in production on these browser-session capability APIs in the same manner as the tRPC session surface unless the explicit existing override is enabled.

## Known gap — do not overclaim

`/a/:token` redirects an unauthenticated browser to `/login?next=...`, but the current login UI has not yet been proven to honor that `next` parameter end-to-end. Therefore cross-session "scan once, log in, continue automatically" is **not yet complete**. The action bridge is usable for an already authenticated session, and the continuation behavior must be closed and tested before claiming zero-friction QR login/action handoff.

Passkeys/WebAuthn are also not implemented by this checkpoint.

## Tests / CI state

Source tests added:

- `server/capabilities/dynamicCapabilityKernel.test.ts`
- `server/capabilities/qrSvg.test.ts`

No test PASS is claimed. GitHub push workflows are currently ending as `startup_failure` before jobs are created (latest observed run for this implementation family: `33336774939`). The current execution environment also could not clone the private repository through the container network, so it could not substitute a local frozen-install/typecheck/test/build receipt.

## Production state

- **DEPLOYED_TO_HRB705 = NO**
- **MIGRATION_0055_APPLIED = NO**
- **MIGRATION_0056_APPLIED = NO**
- **DNS_CHANGED = NO**
- **REAL_DATA_WRITES = 0**
- **PRODUCTION_SECRET_CHANGES = 0**

Namecheap support's current user-visible state says the August 22 VPS backup restoration remains in progress. Do not Boot/Reinstall/Rescue, initialize a blank server, change DNS, or deploy this branch until restoration completes and the restored runtime is inspected read-only.

## Mandatory resume sequence

After Namecheap sends the completion/Welcome confirmation and the VPS is no longer administratively suspended:

1. Read-only inspect HRB705: hostname, IP, services, containers, PostgreSQL, `/opt` releases, restored deployed SHA.
2. Compare restored SHA to the then-current `hrb-phase3-orchestration` head; preserve restored runtime evidence before changing anything.
3. Run frozen dependency install, TypeScript check, targeted capability/QR tests, full tests, production build.
4. Run migrations 0055 and 0056 against disposable PostgreSQL first and verify constraints, append-only triggers, tenant isolation, duplicate task collapse, action consume race behavior, loyalty idempotency and insufficient-balance refusal.
5. Close the login `next` continuation gap and test authenticated/unauthenticated QR journeys.
6. Only after all gates pass, deploy under the standing HRB705 authorization, verify deployed SHA/PostgreSQL/services/public URL, and rollback automatically on any mismatch/failure.
7. Update `CURRENT_STATE.md` and `TASK_LEDGER.json` with executed receipts; do not convert this checkpoint to PASS from source presence alone.
