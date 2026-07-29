# ADR-0001: Single Operational Source of Truth

- Status: Accepted
- Date: 2026-07-29

## Context

HRB materials exist across the production server, Manus exports, historical repositories and branches. Copying complete applications into one repository would create parallel runtimes, duplicate authentication and incompatible data models.

## Decision

`halavhrb-core/hrb-engine` is the only operational source of truth. Unique capabilities from other sources are imported only after provenance review and adaptation to the canonical stack. `hrb-backend` remains an engineering knowledge source. The financial architecture remains an isolated bounded system connected by versioned contracts.

## Consequences

- No second backend or ORM inside the product.
- Legacy features require decomposition and adaptation.
- Source manifests and consolidation ledgers are mandatory.
- Repository or server cleanup cannot precede verified preservation.
- Operational deployments must trace to an approved `hrb-engine` commit.

## Rejected alternatives

- Running multiple repositories as equal production authorities.
- Copying the entire Manus export under a subdirectory.
- Treating the server filesystem as the permanent source of truth.

## Reversal

Reversal requires a superseding ADR, migration plan, data compatibility proof and explicit approval.