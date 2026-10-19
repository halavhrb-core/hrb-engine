# Bounded local camera and image scan — 2026-10-19

Task: `HRB-PHASE1-ONBOARDING-EXTRACTION-20261018`  
Branch: `audit/phase1-prefill-idempotency-20261018`  
Code: `877a682034b69d3d743dd3f3d1c9dfd1173783c0`  
Status: **NOT ACCEPTED**

## Integrated change

- Extended the existing `CameraScan`; no parallel scanner, storage system, database table, dependency, or provider was added.
- A live-camera result is accepted only after two consecutive identical type/value candidates. A changed value or QR/barcode type resets the consensus.
- Added an explicit local-image path for JPEG, PNG, or WebP files up to 12MB. The image is decoded in browser memory, closed after use, never uploaded, and no embedded URL is opened.
- Unsupported detector formats, empty/oversized images, invalid lengths, and duplicate type/value results fail closed before the draft is changed.
- Existing native `BarcodeDetector` support remains opportunistic; the existing `jsQR` fallback remains the QR decoder. Camera acquisition still requests `audio: false`.
- GS1-shaped content is preserved opaquely. This change does not infer expiry, lot, product name, or manufacturer.

## Verification

Command: `node --experimental-strip-types --test scripts/onboarding-scan-draft.test.mjs`

Result: **13 passed, 0 failed, exit 0**. Six new policy cases cover explicit format mapping, opaque normalization and limits, bounded image admission, two-hit consensus, mismatch/reset behavior, and invalid threshold rejection. Seven prior draft/readback contracts also remain green because this file changed materially.

Exact source blob readback:
- `CameraScan.tsx`: `6dd26bfa0bcc2e9dab67276118b1ea4b5dcbb949`
- `scanPolicy.ts`: `487beb6c7722e33cd8aae90f4b96e74f9ce68b6b`
- test: `28c1c4af2d6e59b1b5b07073fa5e8ee35c28c7f7`

GitHub Actions run [39291675183](https://github.com/halavhrb-core/hrb-engine/actions/runs/39291675183) targeted the exact code SHA but ended `BuildFailed/startup_failure` with zero jobs. Therefore TypeScript/build, browser still-image decoding, physical camera accuracy, and PostgreSQL acceptance remain unverified. The pure policy tests are not evidence of camera hardware accuracy.

## Safety boundary and next gate

No image/video was uploaded, no customer or production data was read or written, and no inventory item/movement, accounting entry, external message, merge, or deployment occurred. Next: restore GitHub Actions job startup, run exact-head TypeScript/build/PostgreSQL acceptance, then verify the browser path with controlled QR and supported linear-barcode fixtures plus an approved HTTPS physical-phone camera matrix. Do not add the first inventory movement before the approved-item database gate passes.
