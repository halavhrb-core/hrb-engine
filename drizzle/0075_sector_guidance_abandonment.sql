-- W07 explicit guidance abandonment. No business, provider or customer-data write.
BEGIN;

ALTER TABLE tenant_sector_guidance_events
  DROP CONSTRAINT IF EXISTS tenant_sector_guidance_events_event_type_check;
ALTER TABLE tenant_sector_guidance_events
  DROP CONSTRAINT IF EXISTS tenant_sector_guidance_events_event_type_ck;
ALTER TABLE tenant_sector_guidance_events
  ADD CONSTRAINT tenant_sector_guidance_events_event_type_ck CHECK (event_type IN (
    'ATTEMPT_STARTED','ATTEMPT_RESUMED','ERROR_RECORDED','ATTEMPT_COMPLETED','ATTEMPT_ABANDONED'
  ));

COMMIT;
