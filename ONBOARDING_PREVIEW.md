# Registration and initial setup candidate

This candidate is NOT ACCEPTED and must not be transferred or deployed as production.

Build from a clean checkout with the canonical frozen pnpm lock: `pnpm install --frozen-lockfile`, `pnpm check:onboarding`, `pnpm test:onboarding`, `pnpm build:onboarding`.

The generated `dist-onboarding` contains the server, independent client, runtime npm lock, source inventory and artifact SHA256 manifest. Install runtime dependencies using `npm ci --prefix dist-onboarding`. Set `HRB_ONBOARDING_ENV=isolated_preview`, a dedicated `ONBOARDING_DATABASE_URL`, a synthetic `JWT_SECRET` of at least 32 characters and `ONBOARDING_PUBLIC_ORIGIN`. Run `node dist-onboarding/server.mjs` behind the approved HTTPS reverse proxy. Never reuse production database credentials.

The runtime does not mount the full application router, operational UI, retail routes or worker. Registration and initial setup use canonical authentication and a restricted onboarding router. Scans remain local and populate a review field; scanned URLs are not opened automatically.

## Evidence and unresolved gates

On 2026-10-18 the independent source snapshot built successfully (39 server inputs and 9 client inputs). TypeScript scope and 17 actual loopback HTTP checks pass. Four additional database/SMTP/two-session tests are present but SKIPPED locally because PostgreSQL is unavailable. These results are separate from the previously verified 34 contract tests across five suites; those suites were not rerun.

The local bundle reports UNCOMMITTED because the snapshot is not a clean Git checkout. Rebuild from the eventual clean commit before claiming deployed/source SHA parity. Local tooling uses Vitest 3.2.7; canonical frozen-lock CI remains necessary.

Still required: isolated PostgreSQL schema/migration closure; real two-institution session tests; actual provider email/OAuth acceptance; browser and physical camera scanning; server-side prefill retry/idempotency validation; clean-commit build and external preview SHA parity. A configured OAuth provider does not prove successful authorization. A green device indicator does not prove Desktop Commander command quota is available.

No production change, customer-data write, completed deployment, acceptance or transfer is claimed.

## Development preview candidate — 2026-10-19

After installing the canonical dependencies and configuring the same isolated database/session/origin settings, `pnpm dev:onboarding` starts the restricted API and Vite middleware on the same loopback port (default 3401). Client edits use Vite HMR; server edits are watched by tsx. This keeps Vite out of the production bundle. With a custom PORT and no explicit public origin, the browser origin now follows the listener port.

The exported source now explicitly includes the HTML entry, development entry, configuration checks and tsx dependency. The earlier historical build did include HTML automatically through Vite's module inventory; an earlier suspicion of a missing HTML artifact was not confirmed.

Validation in this session: seven configuration tests PASS; scoped TypeScript PASS; 17 HTTP tests PASS; six PostgreSQL tests SKIPPED; standalone build PASS using a separate npm validation toolchain (Vite 7.1.7, Vitest 3.2.7, TypeScript 5.9.3), not frozen-lock pnpm CI. Live `tsx` startup returned EPERM when opening its IPC socket; HMR and a visible running preview are NOT VERIFIED. No bypass or deployment occurred.

The owner now requests smart registration AND daily operations only. This change prepares registration development; it does not mount the operational routers or claim the expanded scope is complete. Daily-operation extraction and end-to-end storage/accounting acceptance remain in the existing task ledger. The two newest Replit apps were identified as home-node protection/مرسى, so neither was used as an HRB transfer destination.

