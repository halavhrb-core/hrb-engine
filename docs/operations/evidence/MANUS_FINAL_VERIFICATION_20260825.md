# Manus final local verification — 2026-08-25

**Canonical repository:** `halavhrb-core/hrb-engine`

**Canonical branch:** `hrb-phase3-orchestration`

**Codex closure base:** `29f3f626aaa056302c510bbe0ee7a999ed2581b7`

**Scope:** Local source verification and one source-level regression repair only. No production, HRB705, SSH, `hrbctl`, browser, real data, or external account was used.

## Verified preservation

The post-Codex canonical tree retains the Manus governance surfaces for legal admission, tenant resolution, platform-owner allow-list enforcement, source-bound AI governance, Google Maps browser/server separation, API-key protection, privacy centre, and audit/trust controls. It also retains Codex's fail-closed admission, RBAC, tenant-bound foreign-key, accounting, inventory, customer, and PostgreSQL-only work.

## Regression found and repaired

The routed `/insurance` logistics page contained browser-only hardcoded policy, insurer, coverage, shipment, claim, and OTP-success data. It displayed a live policy and immediate activation even though it had no server query, mutation, insurer channel, OTP provider, audit receipt, or tenant-scoped insurance integration. This was a real **fake-readiness/demo fallback regression**.

The page was replaced with an explicit `INSURANCE_INTEGRATION_NOT_CONFIGURED` boundary. It now refuses browser-side policy issuance, coverage activation, OTP validation, shipment display, and claim creation until an authenticated tenant-scoped server integration, approved insurer channel, verification provider, and audit trail exist. The logistics route remains guarded by `RouteGuard moduleCode="logistics"`.

## Local evidence

| Gate | Result |
|---|---|
| Targeted UI/navigation/governance regression suite | PASS — 24 tests across 5 files |
| TypeScript | PASS |
| Hermetic Vitest | PASS — 522 passed, 79 database tests explicitly skipped, 0 failed |
| Production build | PASS — local bundle completed |
| Real data writes | `0` |
| Production/server/browser access | Not used |

## Scope boundary

This evidence establishes source integrity and truthful UI behavior only. It does not claim production deployment, external insurer connectivity, Microsoft OAuth, Google Maps, AI E2E, legal certification, or admission of real data. Those controls remain external or operational gates as recorded in the canonical Codex closure evidence.

```text
MANUS_LOCAL_VERIFICATION=PASS
INSURANCE_FAKE_READINESS_REGRESSION=REPAIRED
REAL_DATA_WRITES=0
```
