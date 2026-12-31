# HRB705 on Cloud Run in Dammam

This is an operator command for an approved release. Opening a pull request does not submit it.
Use an authenticated checkout of `halavhrb-core/hrb-engine` and Node 24.
Check the packaged inputs from a branch under review without calling Google or Docker.

```bash
bash scripts/build-hrb705-image.sh --verify-archive
```

## Prepare the target project

- Use the approved Google Cloud project with Cloud Build, Cloud Run, Artifact Registry and Secret Manager enabled in a configuration that permits `me-central2`. Prepare a regional Docker repository named `hrb` and the runtime account `hrb-engine@PROJECT_ID.iam.gserviceaccount.com`.
- Give the builder permission to publish to that repository, deploy the service, act as the runtime account and read secret version metadata. The build reads no secret payloads. The runtime account needs access to the four secret payloads. Use the same secret names and environment variable names below.
- Set `DATABASE_URL` to a reachable PostgreSQL database with all reviewed migrations already applied. Provision private network or Cloud SQL connectivity separately if needed. The deployment does not create a database or run migrations.
- Set `JWT_SECRET` to at least 32 characters. Use a 64-character hexadecimal key for `HRB_ENCRYPTION_KEY`. Keep the existing independent 32-byte `HRB_SECRET_ENCRYPTION_KEY` in hex or Base64. Changing its bytes may make stored credentials unreadable. Do not supply these values as build substitutions. Before starting the server, the image validates the injected values with `node scripts/preflight-hrb705.mjs`.
- For email registration, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and a verified `SMTP_FROM` separately on the service, with credentials in Secret Manager. The four infrastructure secrets alone cannot deliver a verification code. Verify delivery before opening registration. The readiness probe checks the release and database, not email delivery.
- Apply and review `drizzle/0073_otp_timestamptz.sql` before starting the new code, using the original database time zone. It locks the OTP table during conversion and invalidates outstanding legacy codes once. Allow a fresh code request after the cooldown. The Cloud Build command does not apply it.
- The application uses PostgreSQL for the retail flow. Add `REDIS_URL` separately if another enabled service requires it. The deployment preserves other existing environment settings.

## Reproduce the local grocery rehearsal

Run in an isolated checkout with Node 24, frozen dependencies and a Playwright Chromium binary. Use separate disposable PostgreSQL 16 databases for the full suite and the rehearsal. Set the PostgreSQL time zone to `Asia/Riyadh` and provision the empty schemas with `scripts/provision-test-database.sh` before each run. Keep all connection strings out of logs and shell history.

```bash
export TZ=Asia/Riyadh
unset REDIS_URL
corepack pnpm check
DATABASE_URL="$SUITE_DB" HRB_TEST_DATABASE_URL="$SUITE_DB" corepack pnpm test --maxWorkers=5
corepack pnpm build
node scripts/package-hrb-missions.mjs
node scripts/test-hrb-source-reads.mjs
HRB_TEST_DATABASE_URL="$POS_DB" HRB_TEST_SOURCE_SHA="$(git rev-parse HEAD)" \
  HRB_TEST_RECEIPT_PDF="$PWD/pos-rehearsal.pdf" node scripts/retail-production-rehearsal.mjs
```

Use a loopback URL with an explicit port and a fresh `hrb_test` database for `POS_DB`. Keep port 8080 free. The test writes synthetic records, uses an authenticated local SMTP sink, and creates synthetic legal approval and cashier fixtures after confirming the initial admission gate. It blocks the first checkout on a stock lock so a second request can overlap it. It also retries after commit and checks changed payment and quantity. The local Git reference is a fixture. The receipt is operational only.

## Submit after review and approval

Set `PROJECT_ID` to the approved project ID. Start from the clean, current `hrb-phase3-orchestration` branch after the release changes have landed and been rechecked.

```bash
git fetch origin hrb-phase3-orchestration
bash scripts/build-hrb705-image.sh --submit-dammam "${PROJECT_ID:?Set the approved project ID}"
```

The wrapper compares the local SHA to the remote canonical SHA, then runs `gcloud builds submit` on the committed allowlist. Submitting the repository root directly would omit the generated release references and upload unrelated files. Cloud Build checks the SHA again against both staged references, resolves the latest enabled version number for each secret (fails if the latest version is disabled), builds the Linux AMD64 image, pushes a tag unique to the commit and build, and deploys `hrb-engine` on port 8080. Cloud Run uses the normal service traffic policy and a startup probe on `/ready`. The command does not grant public access or update DNS.

## Verify before customer onboarding

Use the authorized service URL. Require HTTP 200 on `/api/health` and `/ready`, a positive database check and release identity, and the same commit and canonical head on `/api/version` as the approved remote branch. Confirm the active revision and traffic allocation in Cloud Run. If the identity or data checks fail, withhold customer access and restore the previously verified revision's traffic where available.
