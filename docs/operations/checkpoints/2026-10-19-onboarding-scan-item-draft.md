# HRB Phase 1 — scan-to-item local draft and atomic server confirmation (2026-10-19)

**Status:** CODE CANDIDATE; local draft contracts PASS; PostgreSQL/CI/physical camera acceptance pending. No production change or customer-data write.

## Change

- Continued PR #79 on `audit/phase1-prefill-idempotency-20261018`; code head `0d4e79816c9f5f84ab9ba58b1be1d9837d971c2c`.
- The existing camera/manual input now leads to an explicit item draft: identifier type/value, proposed item name, and one of the approved label colors `DARK_PINK`, `BLUE`, or `YELLOW`.
- A draft must be saved locally before server confirmation. The local-storage key is scoped by server-derived tenant ID and signed-in user email, supports resume after reload, rejects corrupt/foreign-scope data, and has an explicit local discard.
- The existing `business_prefill_requests` transaction remains the only server request store. Item name/color are written in the same immutable `BUSINESS_PREFILL_REQUESTED` audit event. No table, scan engine, or parallel persistence path was added.
- Concurrent retries still serialize on tenant + identifier type + identifier hash. An identical retry returns the original request; a changed item name/color for the same active identifier fails with `PREFILL_ITEM_DRAFT_CONFLICT`.
- Raw QR/barcode values remain unpersisted server-side. A QR can carry up to 2048 characters; non-QR identifiers remain capped at 256.

## Verification

- Executed locally: `node --experimental-strip-types --test scripts/onboarding-scan-draft.test.mjs`.
- Result: 4 tests, 4 PASS, 0 FAIL. Covered tenant/user scoping, all three label colors, corrupt-data removal/discard, a GS1 Digital Link-shaped URI, and the separate QR/barcode limits.
- Updated disposable-PostgreSQL acceptance cases now assert item-draft audit evidence, six-way replay coalescing, tenant/type isolation, and conflict on changed draft. **Not executed in this run** because no disposable PostgreSQL channel was available.
- GitHub Actions run [39215156539](https://github.com/halavhrb-core/hrb-engine/actions/runs/39215156539) ended `startup_failure` before a job executed; this is not a test failure and not a PASS.
- Physical camera/HTTPS preview remains unverified.

## Standards and integration audit

- GS1 Digital Link URI Syntax 1.7.0 was published 7 August 2026: https://ref.gs1.org/standards/digital-link/uri-syntax/1.7.0/. This change only preserves a URI as opaque local input and hashes it on the server. It does not parse Application Identifiers or infer GTIN, batch, expiry, manufacturer, or quantity.
- Meta's official Embedded Signup version page states v2 was deprecated on 15 October 2026 and directs integrations to v4: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/versions.
- Repository search at this branch found no `sessionInfoVersion`, `whatsapp_business_app_onboarding`, or Embedded Signup v2/v4 configuration. HRB impact is therefore **not established**; no WhatsApp configuration or message flow was changed.

## Remaining gates

1. Run the updated PostgreSQL enrollment/idempotency suite against a disposable loopback PostgreSQL database with migrations.
2. Run exact-head frozen-lock typecheck, onboarding tests, and build; CI currently fails before job startup.
3. Verify live HTTPS preview/HMR and a real phone camera without uploading video.
4. Only after those gates, connect the confirmed draft to the canonical item creation/review path; this candidate deliberately does not create inventory or financial effects.
