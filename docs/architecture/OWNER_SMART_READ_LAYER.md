# Owner Smart Read Layer

## Purpose

The Owner Smart Read Layer sits above the existing `business_passports`, `source_mirror_connections`, governed source store, `intake_*`, reconciliation, audit and Legal Data Admission boundaries. It does not create a second ingestion engine, connector store, inventory store, accounting store, tenant or customer portal.

It gives a tenant administrator an expiring one-time owner handoff code for a **single registered source mirror**. The handoff is read-only and grants only the declared domains: `INVENTORY`, `ACCOUNTING`, and/or `ADMINISTRATION`. The code proves a narrowly scoped authorization to start a source handoff; it is not an account password, remote-desktop authorization, shell authorization, or write-back token.

## Owner experience

The existing Settings surface exposes a direct action labelled **ربط بيانات المالك**. The owner first registers a source method and labels it. They then issue an expiring handoff for the declared domains. A receiving page describes three lawful read routes: official read-only provider authorization, a locally initiated export, or a tenant-bound file handoff. The page never accepts a provider password and never presents a connection as active without a verified provider receipt.

## Data and authorization model

A handoff is tenant-bound, source-mirror-bound, creator-bound, hashed at rest, short-lived, revocable and single-use. It contains no raw credential. `source_mirror_connections` remains the immutable/read-only source-registration boundary and keeps `write_back_enabled=false`. Owner authorization records retain the source scope, a policy reference, issue/expiry/revocation/consumption state and audit evidence.

No external provider adapter is selected automatically. A connector is `EXTERNAL_GATE` until the owner supplies a provider and completes official authorization. If no adapter is configured, the handoff may be issued but must return `CONNECTOR_NOT_CONFIGURED` for a direct read attempt. The only permitted destinations are source mirror evidence, `intake_*` staging and review; canonical writing remains separately guarded by Legal Data Admission and allowlisted writers.

## Security invariants

- The caller never supplies a tenant identifier or a raw table/column target.
- The handoff cannot cross tenant or source-mirror boundaries.
- The secret is returned exactly once at issue time and only its SHA-256 hash is stored.
- All attempts require a valid, unrevoked, unconsumed and unexpired handoff.
- Remote desktop, device browsing, shell access, password collection and write-back are refused.
- Accounting direct writes, journals and payments remain out of scope for the handoff layer.
- Read records are source/provenance events first; mapping, review, approval and reconciliation remain in the existing core.

## External activation

A real adapter requires the owner’s specific provider, official API/OAuth documentation, an approved least-privilege scope, a source-specific credential stored server-side, and synthetic end-to-end evidence. No NewPoint connector is present in the current configuration; therefore no NewPoint connection is claimed.
