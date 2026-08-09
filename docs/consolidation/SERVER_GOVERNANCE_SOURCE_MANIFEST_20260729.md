# Server Governance Source Manifest — 2026-07-29

## Evidence source

Inventory report:

`/home/hrbadmin/HRB705_FULL_INVENTORY_20260729_000700.txt`

Uploaded analysis copy contained 33,401 lines. The inventory confirms the following governance and architecture sources under the Manus export. This manifest records discovery only; it does not claim byte-level extraction of source contents from an inventory listing.

| Server source | Size | Preliminary decision | Canonical destination / treatment |
|---|---:|---|---|
| `/opt/hrb-manus-export/python-backend/docs/architecture/ARCHITECTURE.md` | 9,605 | MERGE | `docs/architecture/HRB_REFERENCE_ARCHITECTURE.md`; extract unique rules from source content during server-content batch |
| `/opt/hrb-manus-export/python-backend/docs/architecture/PLATFORMS_GUIDE.md` | 9,176 | MERGE | canonical module and platform guide |
| `/opt/hrb-manus-export/python-backend/docs/architecture/CUSTOMER_SERVICE_PORTAL.md` | 9,088 | ADAPT | preserve portal requirements; map to external-user and service-office modules |
| `/opt/hrb-manus-export/python-backend/docs/knowledge/claude/SECURITY_AND_MIGRATION_RISKS.md` | 8,232 | MERGE | security risk register and migration gates |
| `/opt/hrb-manus-export/python-backend/constitution.yaml` | 415 | MERGE | compare machine-readable constraints with `HRB_CONSTITUTION.md`; add schema later if unique |
| `/opt/hrb-manus-export/python-backend/docs/architecture/THEORETICAL_INTEGRATION_REVIEW_AR.md` | 3,485 | ARCHIVE/MERGE | preserve analysis; promote actionable contracts only |
| `/opt/hrb-manus-export/python-backend/docs/migration/GRAB_MASTER_BLUEPRINT_MERGE_STATUS.md` | 2,578 | MERGE | consolidation ledger and unresolved blueprint items |
| `/opt/hrb-manus-export/python-backend/docs/architecture/ROOMS_AND_PLUGS.md` | 2,121 | MERGE | incorporated conceptually into reference architecture; verify unique definitions |
| `/opt/hrb-manus-export/python-backend/docs/architecture/MANUS_HANDOFF_AR.md` | 1,376 | ARCHIVE | retain as provenance/handoff evidence; do not treat as architecture authority |
| `/opt/hrb-manus-export/python-backend/docs/architecture/REPOSITORY_MIGRATION_PLAN.md` | 12,189 | MERGE | master consolidation policy and phased migration plan |
| `/opt/hrb-manus-export/python-backend/governance/CONSOLIDATION_LEDGER.md` | 11,312 | MERGE | canonical source manifest and item-level decisions |
| `/opt/hrb-manus-export/python-backend/governance/MASTER_REPOSITORY_POLICY.md` | 10,066 | MERGE | `MASTER_REPOSITORY_AND_CONSOLIDATION_POLICY.md`; compare source clauses |

## Duplicate source evidence

The inventory also lists a timestamped export copy:

`/opt/hrb-manus-export-20260726T221551Z/python-backend/docs/architecture/ARCHITECTURE.md`

This is not marked duplicate until checksums and content differences are collected. Timestamp or matching filename is insufficient evidence.

## Main-branch gaps addressed in this governance batch

The following missing or incomplete areas were established on the governance branch:

- constitutional authority and approval/deletion rules;
- single operational repository policy;
- canonical architecture layers and module contracts;
- rooms/plugs boundary;
- enterprise scope hierarchy;
- server-bound tenant context;
- user/session/service-account isolation;
- cache, queue, file, search, AI and integration isolation;
- ADR mechanism and initial binding decisions;
- source provenance and non-destructive consolidation rules.

## Remaining extraction requirement

The inventory provides paths, timestamps and sizes but not the full contents of these server files. Before declaring semantic completion, a read-only content bundle or checksums must be produced from the server. Until then, the documents above are a rigorous canonical baseline built from verified project decisions and inventory evidence, while source-specific clauses remain marked for comparison.

## Safety exclusions

The following server material must not be committed during extraction:

- runtime `.env` files;
- secrets, tokens, keys and certificates;
- database volumes or real-data dumps;
- uploads, logs, caches and dependency directories;
- generated builds unless retained as release evidence outside source paths.