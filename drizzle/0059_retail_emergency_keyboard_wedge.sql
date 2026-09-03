-- 0059_retail_emergency_keyboard_wedge.sql
-- Keep legacy Bluetooth provenance valid while accepting the canonical keyboard-wedge reader source.
-- A keyboard-wedge reader may be wired USB or wireless Bluetooth; the source reflects behavior, not transport.
BEGIN;

ALTER TABLE retail_emergency_sales
  DROP CONSTRAINT IF EXISTS retail_emergency_sales_source_kind_check;
ALTER TABLE retail_emergency_sales
  DROP CONSTRAINT IF EXISTS retail_emergency_sales_source_kind_chk;
ALTER TABLE retail_emergency_sales
  ADD CONSTRAINT retail_emergency_sales_source_kind_chk
  CHECK (source_kind IN (
    'MOBILE_CAMERA',
    'BLUETOOTH_SCANNER',
    'KEYBOARD_WEDGE_SCANNER',
    'MANUAL'
  ));

COMMIT;
