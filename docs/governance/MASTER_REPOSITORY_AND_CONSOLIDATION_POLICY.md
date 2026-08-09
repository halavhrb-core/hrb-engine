# Master Repository and Consolidation Policy

## Canonical repositories

- `halavhrb-core/hrb-engine` is the single operational source of truth.
- `halavhrb-core/hrb-backend` is an engineering knowledge and aggregation source, not a parallel runtime.
- The independent financial architecture remains isolated and integrates through approved contracts.

## Consolidation principles

1. Preserve unique value before removing duplication.
2. Compare content, not names or timestamps alone.
3. Record provenance for every imported item.
4. Adapt legacy material to the canonical stack instead of copying whole applications.
5. Do not introduce a second backend, ORM, authentication authority or deployment root.
6. No merge to `main`, deployment, repository deletion or destructive cleanup without the applicable approval gate.

## Classification decisions

Every discovered item receives one decision:

- `KEEP`: authoritative in its current canonical location.
- `MERGE`: combine unique content with an existing canonical item.
- `ADAPT`: preserve capability but rewrite for the canonical architecture.
- `ARCHIVE`: retain for evidence/history outside the runtime path.
- `REJECT_DUPLICATE`: byte-identical or semantically superseded; removal requires proof and approval.
- `QUARANTINE`: suspected secret, unsafe runtime artifact, generated output or unresolved risk.

## Required provenance

The consolidation ledger records:

- source system/repository/server;
- original absolute or repository path;
- source commit/blob SHA or cryptographic checksum;
- discovered and extracted timestamps;
- item category and owner;
- target path;
- decision and rationale;
- reviewer;
- tests/evidence;
- final commit/PR.

## Source priority

No source wins only because it is newer. Priority is determined by:

1. accepted production behavior and verified tests;
2. approved architecture and constitutional rules;
3. security and tenant isolation strength;
4. completeness and maintainability;
5. trustworthy provenance;
6. timestamp as a secondary signal.

## Server material

Server files are evidence and possible sources, not automatically canonical. Runtime `.env`, database volumes, uploads, caches, logs, dependency directories and generated builds are never copied into GitHub. Configuration templates, migrations, source code, scripts and unique documents are reviewed individually.

## Legacy applications

A legacy application is never nested wholesale into `hrb-engine`. Unique capabilities are decomposed into:

- requirements and business rules;
- domain model;
- API contracts;
- data migrations;
- UI flows;
- tests;
- operational scripts.

Each capability is then adapted to the current React/Vite, Express/tRPC and Drizzle architecture unless an ADR authorizes a stack change.

## Secrets and unsafe artifacts

The following are quarantined and excluded from commits:

- `.env*` containing values;
- credentials, tokens, private keys and certificates;
- database dumps with real data;
- runtime session recordings;
- access logs containing personal or sensitive data;
- Docker volumes and object-storage contents.

Any discovered credential is treated as exposed until rotated.

## Duplicate handling

A duplicate may be rejected only when one of the following is proven:

- identical cryptographic checksum;
- exact source ancestry and no local changes;
- semantic supersession documented by a reviewer with a retained archive.

File name similarity is insufficient.

## Branch and PR discipline

- Consolidation occurs on dedicated branches.
- Commits are grouped by domain and remain reviewable.
- Draft PRs describe source paths, changes, risks and validation.
- No force push over reviewed history without explicit reason.
- `main` remains protected from direct experimental imports.

## Completion criteria

A consolidation batch is complete only when:

- every item has a ledger decision;
- imported items have provenance;
- secrets and generated artifacts are excluded;
- architecture and isolation checks pass;
- tests/build succeed where applicable;
- unresolved items are listed explicitly;
- no source is deleted as a side effect.