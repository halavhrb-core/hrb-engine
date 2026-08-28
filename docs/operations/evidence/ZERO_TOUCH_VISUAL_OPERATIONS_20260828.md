# Zero-touch visual operations — implementation checkpoint

Date: 2026-08-28
Repository: halavhrb-core/hrb-engine
Branch: hrb-phase3-orchestration

## Implemented

- Added migration 0054 for metadata-only camera/POS/inventory correlation.
- ITEM_EXIT is correlated against POS and inventory evidence hashes.
- An unmatched exit creates an owner-only critical alert and an automatic bounded capture request.
- Capture requests are limited to explicit angles and 5, 20 or 60 seconds.
- Shelf sweeps are idempotently scheduled in 12-hour buckets without human data entry.
- Camera media stays on the lawful site NVR; HRB stores hashes and reduced metadata only.
- Media URLs, RTSP URLs, Base64, credentials, facial/biometric, plate and audio fields are rejected.
- Attendance cannot be promoted to PRESENT from a single source.
- The router is mounted under retailOperationalControls.closure.automation.visual.
- Canonical deploy and latest-schema gates now include migration 0054.

## Truth state

SOURCE_IMPLEMENTATION=BUILT
POSTGRESQL_0054=PENDING_EXECUTION
TYPECHECK=PENDING_EXECUTION
FULL_TESTS=PENDING_EXECUTION
BUILD=PENDING_EXECUTION
PRODUCTION_DEPLOY=NOT_STARTED
REAL_CAMERA_READS=0
REAL_POS_READS=0
REAL_INVENTORY_READS=0
REAL_DATA_WRITES=0
CAMERA_MEDIA_INGESTION=0
