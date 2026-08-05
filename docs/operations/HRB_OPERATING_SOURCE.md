# HRB operating source

This repository and `hrb-phase3-orchestration` are the only implementation source.

## Fixed identity
- Platform: HRB ENGINE business management
- URL: https://hrb.it.com
- Organization domain: halavhrb.com
- Server: HRB705
- Database: PostgreSQL

## Execution
Validate current state, resume idempotently, implement, test, commit, push without force, update the draft PR, task ledger, and current state. n8n coordinates safe jobs; GitHub is source truth; HRB705 runs verified releases. No executor may retain unreported state.

## Gates
Explicit approval is required for final deletion, main merge, public production deployment, DNS changes, destructive migrations, production-secret rotation, real-data transfer, and production government/financial connections.
