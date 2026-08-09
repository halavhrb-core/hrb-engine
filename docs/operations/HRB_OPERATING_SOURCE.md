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

## Standing production authorization
The owner granted continuous authorization on 2026-08-05 to deploy verified changes automatically from `hrb-phase3-orchestration` to HRB705 and https://hrb.it.com after all required tests and gates pass. Each deployment must verify the deployed SHA, PostgreSQL health, service health, and the public route within five seconds after deployment completion. Any failed deployment, health check, or SHA mismatch must roll back automatically to the last verified healthy release and preserve evidence. No repeated production-deployment approval is required while this authorization remains active.

This standing authorization does not permit merging `main`, changing DNS, final deletion, destructive migrations, real-data transfer, production secret rotation, or production government/financial connections.

## Gates
Explicit approval is required for final deletion, main merge, DNS changes, destructive migrations, production-secret rotation, real-data transfer, and production government/financial connections. Production deployment to the fixed HRB705/hrb.it.com target is governed by the standing authorization above.
