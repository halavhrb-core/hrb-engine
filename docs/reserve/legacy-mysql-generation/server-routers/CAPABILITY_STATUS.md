# Routers held in reserve — honest status

These are not dead code. Each is a written capability whose schema was never
deployed. They are held here rather than registered, because registering a router
that queries a non-existent table produces a runtime failure, not a feature.

## matching.ts — logistics matching engine
Requires four tables that exist in no migration of either generation:
`asset_ratings` · `match_requests` · `match_results` · `market_zones`
Also requires vehicle columns absent from the deployed table:
`current_lat` · `current_lng` · `vehicle_type` · `vin` · `max_payload_kg`
Client dependency: `client/src/pages/sectors/MatchingSector.tsx` (2 call sites)
Status: **EXISTS-BLOCKED** — code complete, schema absent.

## auditReadiness.ts — audit readiness dashboard
Requires three unbuilt tables: `reconciliation_items` · `documents` · `pending_events`
Client dependency: `client/src/pages/sectors/AuditReadiness.tsx` (1 call site)
Status: **EXISTS-BLOCKED** — code complete, schema absent.

## approvals · documentExtractions · locations · organizations · pendingEvents · rbac · reconciliation
Zero client call sites, zero registry imports, zero test references.
Status: **SUPERSEDED** — verified unreferenced by the conjunctive test.

---
Both blocked routers are outside the three declared priority sectors (logistics
operations, spare parts, grocery/supermarket). Building seven tables to satisfy
them would spend the owner's budget on capability that was not asked for in this
cycle. Recorded here so the gap is visible rather than silently absent.
