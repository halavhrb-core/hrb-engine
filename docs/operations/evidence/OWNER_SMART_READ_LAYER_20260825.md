# Owner Smart Read Layer — Evidence

## Scope

The canonical `halavhrb-core/hrb-engine` / `hrb-phase3-orchestration` implementation now has a tenant-bound Owner Smart Read Layer above the existing business-passport, source-mirror, source-provenance, `intake_*`, audit, reconciliation and Legal Data Admission layers.

No separate onboarding engine, customer portal, inventory store, accounting store, connector store, database, domain, branch or repository was created. No HRB705, production, SSH, browser session, provider credential, owner account, device, object storage, NewPoint source, real business data, financial write or connector execution was used.

## Implemented owner handoff

A tenant administrator can register an existing read-only source mirror and issue an `owner_source_handoff` for one source and one or more declared domains: `INVENTORY`, `ACCOUNTING`, `ADMINISTRATION`. The one-time handoff has a random 32-byte token returned only at issue time, SHA-256 storage, a short code, 5–60 minute expiry, revocation, consumption state, tenant/source composite foreign keys, and immutable event records.

The protected `/owner/connect-source` user experience is linked from Settings. It does not accept an account password, provider one-time password, or remote-control permission. It describes the owner’s three lawful paths—official read-only authorization, local export, or tenant-bound file handoff—and makes four boundaries visible: read-only, no write-back, no remote device control, and no accounting journal/payment creation.

A public token consumption endpoint returns `CONNECTOR_NOT_CONFIGURED` when no approved provider adapter exists. This is intentional: it records the authorized handoff without inventing a successful external connection. It marks the handoff consumed and audits the non-connection state. A future real adapter must be provider-specific, officially documented, least-privilege, server-side credentialed, read-only and separately verified with synthetic evidence.

## Security invariants

| Invariant | Implementation |
|---|---|
| Tenant and source binding | Composite foreign keys and tenant predicates on issue/list/revoke/consume. |
| No raw credential | Only token hash is stored; no password input or credential column exists. |
| One-time, short-lived authorization | Token is consumed once; expiry and revocation are enforced. |
| Read-only source | Source mirror requires `READ_ONLY` and `write_back_enabled=false`; any other state is rejected. |
| No fake connection | Missing adapter returns `CONNECTOR_NOT_CONFIGURED`, not `CONNECTED`. |
| Accounting safety | The handoff router contains no journal/payment insert. |
| Source before canonicalization | The layer ends in source mirror/provenance and existing review; Legal Data Admission and allowlisted writers remain separate gates. |

## Validation

| Gate | Result |
|---|---|
| TypeScript | PASS |
| Smart-read / onboarding / flexible targeted tests | PASS — 19/19 |
| Full Vitest suite | PASS — 551 passed; 83 explicit DB skips; 0 failures |
| Production build | PASS |
| PostgreSQL-only contract | PASS — 0 violations |
| Migration `0043` static integrity | PASS |
| `git diff --check` | PASS |

## External connector status

`NewPoint` is not configured in the current connector configuration. No external owner source, OAuth client, API key, refresh token, account or local-agent package is present. Accordingly, this code is **handoff-ready and fail-closed**, not proof that an external provider is connected. Real data remains locked by Legal Data Admission and requires a provider-specific connector plus a disposable PostgreSQL synthetic evidence run before any owner data is admitted.

`REAL_DATA_WRITES=0`.
