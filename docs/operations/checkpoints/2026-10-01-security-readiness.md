# 2026-10-01 — Authorized readiness and Python security gate
Base: d129548b; canonical branch: hrb-phase3-orchestration.

## Authorization and non-secret readiness
Owner explicitly approved presence-only inspection of live service settings. Checked only named keys; no values were printed, persisted or modified.
PRESENT: MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, GOOGLE_MAPS_SERVER_API_KEY, VITE_GOOGLE_MAPS_BROWSER_KEY, HRB_OWNER_EXECUTION_N8N_URL, HRB_OWNER_EXECUTION_N8N_TOKEN, HRB_ENCRYPTION_KEY, HRB_SECRET_ENCRYPTION_KEY.
MISSING: SMTP_HOST, SMTP_USER, SMTP_PASS, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, HRB_S3_ENDPOINT, HRB_S3_BUCKET, HRB_S3_REGION, HRB_S3_ACCESS_KEY_ID, HRB_S3_SECRET_ACCESS_KEY.
Presence is not provider authentication, a successful send or an E2E receipt.

## Preserved concurrent work
Protected backup /opt/hrb-backups/resume-20261001-uCUMzS contains working-source and active-release tracked patches and untracked files; a verified Git bundle preserves unpublished source commits with prerequisite f8d0957ebac80575877ccdb7db8dc361470e5212.
The /opt/hrb-engine head advanced during this session (trial-balance commit 473dd7279). It is being edited by another execution. No reset, checkout, staging, overwrite or build was performed there.
Read the existing canonical-route-reuse checkpoint: eleven accounting/inventory/projects routes are locally implemented there; do not recreate them or call them deployed.
User-provided f8d0957e is a historical base, not the latest remote. pnpm check is the actual TypeScript command.

## Security fix
- Root requirements.txt now pins PyJWT[crypto]==2.15.1 instead of 2.13.0.
- pytest.ini sets testpaths=tests and pythonpath=., fixing the existing CI command without editing protected workflow files.
- The explicit pipefail workflow repair is preserved in docs/operations/patches/2026-10-01-security-ci-pipefail.patch. GitHub rejected the workflow edit because the OAuth connection lacks workflow scope. It is NOT applied; the existing tee pipeline can still mask pytest failure, so inspect the actual test result, not just job status.
- Upstream references: https://pyjwt.readthedocs.io/en/latest/changelog.html and https://github.com/jpadilla/pyjwt/security/advisories/GHSA-gvp8-978c-rx2q

## Evidence
Isolated Python 3.12 virtual environment: /tmp/hrb-security-20261001-venv. Production Python/environment unchanged.
- Install requirements-dev.txt: PASS.
- Auth/security/token/config/password tests: 23 PASS; 2 subtests PASS.
- Canonical Python collection: 128 tests, no collection errors.
- ruff check app tests: PASS.
- bandit -q -r app: PASS.
- pip-audit -r requirements.txt: exit 0, No known vulnerabilities found.
- Full PostgreSQL/Redis-backed Python CI and TypeScript canonical CI: pending new commit execution.
- Prior code commit b4fd7b16 canonical CI was cancelled by a later push; never count it as PASS.

## Open gates
No production deployment or first-client admission is claimed. Full CI, clean release identity, service/provider E2E, missing SMTP/Google/storage configuration and ongoing route work remain open.

## Publication boundary
The unpushed combined commit c1005271 included the protected workflow change and was rejected. Its workflow diff is preserved as the patch above; only our own unpushed commit is amended to publish allowed dependency/configuration changes. No protected-workflow write is retried through another credential.
