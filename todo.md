# HRB Platform TODO

## Phase 1 — Database ✅
- [x] Schema: vehicles, employees, customers, shipments, trips, spareParts, invoices
- [x] Seed 500+ data points via SQL

## Phase 2 — Server (tRPC) ✅
- [x] dashboard router (stats, revenue, charts)
- [x] shipments router (list, filter, search, byId)
- [x] vehicles router (list, status)
- [x] customers router (list, byId)
- [x] employees router (list, role filter)
- [x] spareParts router (list, search)
- [x] invoices router (list, status filter)
- [x] trips router (list)

## Phase 3 — Frontend ✅
- [x] LandingPage with PromoSlider modal (center + X button + backdrop) + PromoTicker live
- [x] HRBLayout with RTL sidebar
- [x] Dashboard page (live stats from DB + recharts)
- [x] Shipments page (table + filter + search + pagination)
- [x] Vehicles page (cards + driver info)
- [x] Customers page (table + order history)
- [x] Employees page (cards + roles)
- [x] Invoices page (table + filter)
- [x] Spare Parts page (table + low stock alerts)
- [x] Trips page (table)

## Phase 4 — Admin ✅
- [x] /admin/readiness page (10 axes + 6 sector slides + 8 integration buttons)

## Phase 5 — QA ✅
- [x] Vitest tests: 1/1 passed
- [x] TypeScript: 0 errors
- [x] Checkpoint + GitHub push

## Phase 6 — L99 BND-30→45 ✅
- [x] DB Migrations: 4 جداول (dead_letter_queue, ilm_events, sensitive_data_audit, system_contracts)
- [x] BND-30 ContextMap: tRPC procedure حقيقية تقرأ من DB
- [x] BND-32 Contracts: CRUD حقيقي مع persistence
- [x] BND-35 SensitiveData: Audit log حقيقي مع AES-256 metadata
- [x] BND-36 DLQ: Dead Letter Queue مع retry/resolve/seed
- [x] BND-37 ILM: Lifecycle events مع retention policy
- [x] BND-38-41 Reliability: DST/TLA/PropertyTest/Chaos metrics من DB
- [x] BND-42-45 Security: eBPF/TEE/Attestation/PQC status من audit records
- [x] RBAC: كل procedure محمية ترفض non-admin
- [x] Tests: 21/21 passed (bnd30-45.test.ts + auth.logout.test.ts)
- [x] TypeScript: 0 errors

## Future Work
- [ ] ZATCA integration
- [ ] Google Maps live tracking
- [ ] WhatsApp notifications
- [ ] Moyasar payments
- [ ] Smart insurance (Carrier's Liability)
- [ ] OTP delivery confirmation
- [ ] AES-256 encryption
- [ ] Redis cache
- [ ] Full audit log
