# HRB Visual Inventory Control Plane

Status: implementation branch. Production is unchanged until review and migration gates pass.

## Goal

Evidence-first inventory scanning for warehouses, shops, factories, yards, trailers and rooms. The confirmed ledger must never contain a hidden/model-only estimate or a duplicate observation.

## Three blocking gates

1. Coverage Gate: the scan must cover every required cell/angle with enough distinct accepted views. The UI guides move left/right/up/down, capture depth/rear, and only shows SCAN_COMPLETE after coverage is complete.
2. Identity & Dedup Gate: each canonical object/stack gets a scan-local identity from tracking and visual fingerprint evidence. Repeated images/video frames do not add to the count.
3. Physical Reality Gate: AI/geometric counts are checked against calibrated dimensions, row x column x layer/depth math, bounding volume and item orientation. Impossible counts are quarantined, never silently accepted.

## Metric truth

All internal geometry is millimetres. Exact metric claims require a verified scale source: reference marker/known dimension, calibrated camera, LiDAR/RGB-D, or scaled multi-view reconstruction. An uncalibrated 2D image can produce a model estimate but cannot produce an exact metric measurement.

## Inventory forms

Supported data model: cartons, bags/sacks, cans, spare parts, bales, crates, pallets, shelves/racks, floor stacks, trailer loads, irregular piles and spread bulk material. Rectangular stacks support width x depth x height (and optional fourth grouping axis), including e.g. 11 x 10 x 10 = 1,100 bales.

## Pack profiles

A tenant item profile stores SKU/name, item dimensions, weight/density when measured, and pack_size. Example: an 'Abu 24' carton is represented by pack_size=24; the system does not guess the pack size from appearance.

## Evidence states

- model_visible: AI observation only; not confirmed.
- verified_visible: directly verified visible count.
- calibrated_geometry: count proven from calibrated geometry.
- geometric_inference: inferred layout/range; not confirmed until its gates pass.
- bulk_estimate: bulk material estimate requiring calibrated volume and verified density for a mass claim.
- duplicate_rejected / physical_conflict: excluded from confirmed totals.

## Completion rule

SCAN_COMPLETE requires PASS for coverage, metric scale when required, identity/dedup, physical reality, and zero unresolved blocking exceptions. Otherwise HRB returns the exact missing coverage/review reason and requests only the additional capture needed.
