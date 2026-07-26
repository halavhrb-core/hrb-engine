# HRB repository consolidation manifest

Status: active, non-destructive consolidation plan  
Target repository: `halavhrb-core/hrb-engine`  
Target branch: `refactor/enterprise-erp-layout`

## Purpose

This manifest is the control gate for consolidating the four HRB repositories without copying duplicate implementations, losing provenance, or creating competing runtimes. It does not authorize deletion, merge to `main`, deployment, or external transfer.

## Verified sources

| Source | Verified reference | Classification | Consolidation decision |
|---|---|---|---|
| `halavhrb-core/hrb-engine` | PR head `5e441183bf01215fc1901fd1dd5276e66a364b5f` | Current runtime: React/Vite, Express/tRPC, Drizzle/MySQL | Primary runtime and only integration destination |
| `halavhrb-core/hrb-backend` | branch `hrb-phase3-orchestration`; README blob `350bbda1abec7b024f749c4809550b3336d71fdd` | Separate FastAPI/PostgreSQL implementation and security/domain work | Do not copy as a second backend. Port unique capabilities through TypeScript contracts, tests and migrations |
| `halavhrb-core/hrb-platform-core` | main `800007cb3bfb3aea28c677950b66e8c1fa4c3707`; README blob `2155324722294ac488444a347ac53fe5f41e6324` | Small legacy architecture/ideas repository | Preserve useful unique material under `docs/architecture/legacy-platform-core/`; executable code requires review first |
| `halavhrb-core/grab-master-blueprint-` | main `9f9146deb010b20b204396d3fca0bbc57f75f09b`; README blob `489e62c78d1fa96af13480fc9e91c68539220094` | Governance and foundation documents, explicitly not runtime code | Preserve canonical documents under `docs/governance/legacy-blueprint/`, with source SHA per file |

## Authority rules

1. There is one runtime authority: `hrb-engine`.
2. A file is not copied merely because its name differs. Compare purpose, data model, API contract and tests first.
3. When two implementations cover the same capability, keep the implementation compatible with the current engine stack. Extract only unique rules, migrations or tests from the other source.
4. Every imported artifact must record source repository, source path, source blob SHA and destination path.
5. Runtime code cannot be marked integrated until `check`, `test` and `build` pass on the destination SHA.
6. Tenant isolation, authorization, audit and financial rules use fail-closed defaults. No wildcard permission and no client-selected tenant authority.
7. Do not import secrets, credentials, generated artifacts, dependency folders, local data, fake business records or environment files.
8. No source repository or file is deleted during consolidation. Deletion requires a separate explicit owner authorization after verified parity and recovery manifest.

## Destination layout

- `client/`: current web application; no second frontend.
- `server/`: current Express/tRPC runtime; unique backend capabilities are ported here.
- `drizzle/`: destination database migrations and schema history.
- `shared/`: versioned shared contracts and domain types.
- `docs/governance/`: governance sources and adopted decisions.
- `docs/architecture/`: legacy architectural material and accepted target architecture.
- `docs/consolidation/`: inventory, comparisons, provenance and acceptance results.

The existing root layout remains unchanged until CI is available. A speculative move to `apps/*` or `packages/*` is prohibited because it would create broad churn before the current build is proven.

## Capability migration queue

| Priority | Capability source | Required destination output | Acceptance gate |
|---|---|---|---|
| P0 | Backend tenant/auth/session rules | Current tRPC procedures and session contract | Owner/admin/user tests; tenant A denied B; revocation enforced |
| P0 | Backend PostgreSQL isolation evidence | Engine-compatible database isolation design | Real database test with non-owner DB role |
| P0 | Blueprint access and isolation governance | Adopted ADRs, not copied claims | No contradiction with runtime schema or RBAC |
| P1 | Backend audit/approval/document rules | TypeScript domain contracts and tests | Human approval and immutable audit behavior tested |
| P1 | Platform-core unique architecture ideas | Curated architecture notes | Each retained item has an owner, status and implementation link |
| P2 | Sector/logistics/pricing capabilities | One canonical module implementation | No duplicate router, table or permission namespace |

## File-level intake procedure

For each candidate:

1. Fetch the exact source file and blob SHA.
2. Classify it as duplicate, unique, conflicting, obsolete, generated or unsafe.
3. If duplicate, record the canonical destination and do not copy it.
4. If unique documentation, preserve it with provenance.
5. If unique code, write an engine-native implementation plus tests; do not place a parallel application subtree in the repository.
6. Run destination gates and record the destination commit SHA.
7. Only after parity is proven may the source become an archival candidate.

## Current blockers

- GitHub Actions run `30174964639` was stopped before the first step because the organization account is locked by a billing issue. Typecheck, tests and build remain unverified.
- Therefore no broad runtime moves or dependency cleanup are safe yet.
- Repository-level tree/archive import is not being used as a substitute for review; intake proceeds file by file with provenance.

## Completion definition

Consolidation is complete only when all source files are classified, all retained capabilities have one canonical destination, destination CI is green, tenant isolation is proven, recovery hashes exist, and the owner separately approves any archival or deletion action.
