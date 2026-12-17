#!/usr/bin/env bash
set -Eeuo pipefail

# Verifies the canonical schema introduced after 0036. This script never mutates
# PostgreSQL; it is called by the canonical deploy gate after migrations have
# already been applied to the disposable clone and, only after all gates pass,
# to production.

DB_USER="${1:?DB user required}"
TARGET_DB="${2:?target database required}"

# In CI only, check the same 114 gates on the two disposable replay databases.
# Two-argument calls from the deployment gate retain the original Docker route.
if [[ $# -eq 3 && "$3" == "--disposable-loopback" ]]; then
  [[ "$TARGET_DB" =~ ^hrb_test_replay_[0-9]+_[0-9]+(_restore)?$ ]] || exit 2
  [[ "$DB_USER" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ && "${PGPORT:-}" =~ ^[0-9]{1,5}$ ]] || exit 2
  unset PGSERVICE PGHOSTADDR PGSERVICEFILE
  export PGOPTIONS='-c default_transaction_read_only=on'
  q() {
    psql -X -w -h 127.0.0.1 -p "$PGPORT" -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$TARGET_DB" -Atqc "$1"
  }
elif [[ $# -eq 2 ]]; then
  q() {
    docker exec hrb-postgres psql -X -U "$DB_USER" -d "$TARGET_DB" -Atqc "$1"
  }
else
  exit 2
fi

assert_eq() {
  local gate="$1" expected="$2" sql="$3" actual
  actual="$(q "$sql")"
  if [ "$actual" != "$expected" ]; then
    echo "FAIL=LATEST_SCHEMA_${gate}:${TARGET_DB}:${actual}:EXPECTED_${expected}"
    return 1
  fi
}

# 0037-0038: tenant-qualified foreign keys and persisted customer operating fields.
assert_eq TENANT_INVENTORY_FKS 3 "select count(*) from pg_constraint where conname in ('inventory_items_tenant_warehouse_fk','inventory_movements_tenant_item_fk','shipments_tenant_customer_fk');"
assert_eq CUSTOMER_FIELDS 5 "select count(*) from information_schema.columns where table_schema='public' and table_name='customers' and column_name in ('vat_number','contact_name','address','credit_limit','payment_terms_days');"

# 0039-0041: activation/onboarding, role/passport/source mirror, setup progress and DB integrity.
assert_eq ONBOARDING_TABLES 7 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('business_activation_journeys','business_role_templates','business_passports','source_mirror_connections','compliance_credentials','tenant_sector_template_configs','tenant_setup_progress');"
assert_eq ONBOARDING_INTEGRITY 2 "select count(*) from pg_constraint where conname in ('tenant_setup_progress_source_mirror_fk','tenant_setup_progress_intake_batch_fk');"

# 0042-0044: flexible migration, owner smart-read handoff and metadata-only operational events.
assert_eq FLEXIBLE_ONBOARDING_TABLES 7 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('global_automotive_parts_master','global_grocery_products_master','tenant_catalog_bindings','flexible_onboarding_runs','one_time_migration_passes','migration_manifests','migration_manifest_chunks');"
assert_eq OWNER_SMART_READ_TABLES 2 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('owner_source_handoffs','owner_source_handoff_events');"
assert_eq OPERATIONAL_EVENT_TABLES 4 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('operational_source_profiles','operational_observed_events','operational_event_correlations','operational_event_audit_log');"

# 0045-0048: retail role separation, purchase workflow and generic read-only connector contracts.
assert_eq RETAIL_OPERATION_TABLES 8 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('retail_user_access_scopes','retail_owner_authorizations','retail_purchase_requests','retail_purchase_request_lines','retail_goods_receipts','retail_goods_receipt_lines','retail_payment_requests','retail_shift_closures');"
assert_eq RETAIL_CONNECTOR_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='retail_connector_contracts';"
assert_eq RETAIL_CONNECTOR_PROVIDER_LABEL 1 "select count(*) from information_schema.columns where table_schema='public' and table_name='retail_connector_contracts' and column_name='provider_label';"
assert_eq RETAIL_CONNECTOR_CONSTRAINTS 2 "select count(*) from pg_constraint where conrelid='retail_connector_contracts'::regclass and conname in ('retail_connector_contracts_provider_key_check','retail_connector_contract_provider_label_ck');"

# 0049-0050: owner/account control plane plus attributable and priced AI usage ledger.
assert_eq OWNER_ACCOUNT_TABLES 4 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('user_experience_preferences','account_closure_requests','account_support_requests','document_signature_requests');"
assert_eq AI_USAGE_ATTRIBUTION_COLUMNS 7 "select count(*) from information_schema.columns where table_schema='public' and table_name='ai_usage_log' and column_name in ('provider_name','user_id','session_id','agent_id','workflow_id','correlation_id','request_kind');"
assert_eq AI_PROVIDER_PRICING_COLUMNS 5 "select count(*) from information_schema.columns where table_schema='public' and table_name='ai_providers' and column_name in ('pricing_mode','cost_per_request_sar','cost_per_minute_sar','input_cost_per_1m_tokens_sar','output_cost_per_1m_tokens_sar');"
assert_eq AI_USAGE_PRICING_COLUMNS 3 "select count(*) from information_schema.columns where table_schema='public' and table_name='ai_usage_log' and column_name in ('billing_unit','billable_quantity','cost_source');"

# 0051: evidence-bound supermarket operational closure.
assert_eq RETAIL_CLOSURE_TABLES 7 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('retail_closure_sessions','retail_closure_sites','retail_closure_zones','retail_closure_tasks','retail_closure_observations','retail_closure_discrepancies','retail_closure_connector_receipts');"
assert_eq RETAIL_CLOSURE_CANONICAL_FKS 3 "select count(*) from pg_constraint where conname in ('retail_closure_sites_branch_fk','retail_closure_sites_warehouse_fk','retail_closure_sites_vehicle_fk');"

# 0052: owner-granted partner/developer access and usage receipts.
assert_eq RETAIL_PARTNER_TABLES 2 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('retail_partner_key_grants','retail_closure_partner_api_usage');"
assert_eq RETAIL_PARTNER_ACTOR_COLUMNS 2 "select count(*) from information_schema.columns where table_schema='public' and column_name='actor_api_key_id' and table_name in ('retail_closure_observations','retail_closure_connector_receipts');"
assert_eq RETAIL_PARTNER_FKS 2 "select count(*) from pg_constraint where conname in ('retail_closure_observations_api_key_fk','retail_closure_connector_receipts_api_key_fk');"

# 0053: observed truth must have evidence, and verified closure becomes immutable.
assert_eq RETAIL_OBSERVED_EVIDENCE_CONSTRAINT 1 "select count(*) from pg_constraint where conname='retail_closure_observed_requires_evidence_ck' and convalidated=true;"
assert_eq RETAIL_CLOSURE_IMMUTABILITY_TRIGGERS 7 "select count(*) from pg_trigger where not tgisinternal and tgname in ('trg_retail_closure_sites_parent_open','trg_retail_closure_zones_parent_open','trg_retail_closure_tasks_parent_open','trg_retail_closure_observations_parent_open','trg_retail_closure_discrepancies_parent_open','trg_retail_closure_connector_receipts_parent_open','trg_retail_closure_sessions_immutable_after_close');"

# 0054: zero-touch, metadata-only visual correlation, owner alerts and bounded capture requests.
assert_eq ZERO_TOUCH_VISUAL_TABLES 6 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('retail_visual_events','retail_visual_capture_requests','retail_owner_visual_alerts','retail_attendance_quorum','retail_visual_gate_runs','retail_visual_final_decisions');"
assert_eq ZERO_TOUCH_OWNER_ONLY 1 "select count(*) from pg_constraint where conrelid='retail_owner_visual_alerts'::regclass and conname='retail_owner_visual_alerts_owner_only_check';"
assert_eq ZERO_TOUCH_SEVEN_GATES 2 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('retail_visual_gate_runs','retail_visual_final_decisions');"
assert_eq ZERO_TOUCH_NO_SINGLE_SOURCE_ATTENDANCE 1 "select count(*) from pg_constraint where conrelid='retail_attendance_quorum'::regclass and conname='retail_attendance_no_single_source_ck';"

# 0028 owner/renter domain: tenant-scoped parties, properties, units, ownerships and certified leases.
assert_eq OWNER_RENTER_TABLES 5 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('real_estate_parties','real_estate_properties','real_estate_units','property_ownerships','real_estate_leases');"
assert_eq OWNER_RENTER_LEASE_CONSTRAINTS 2 "select count(*) from pg_constraint where conname in ('real_estate_leases_active_certified_ck','real_estate_leases_contract_uq');"

# 0055: dynamic capability action tokens, single-use consumption receipts and bounded tasks.
assert_eq DYNAMIC_CAPABILITY_TABLES 3 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('dynamic_action_tokens','dynamic_action_consumptions','capability_tasks');"

# 0056: tenant-scoped loyalty configuration, accounts and append-only points ledger.
assert_eq LOYALTY_TABLES 3 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('loyalty_programs','loyalty_accounts','loyalty_ledger');"
assert_eq LOYALTY_LEDGER_APPEND_ONLY 1 "select count(*) from pg_trigger where not tgisinternal and tgname='loyalty_ledger_no_update';"

# 0057: consent-gated subscriber support bridge and ephemeral signaling.
assert_eq SUPPORT_BRIDGE_TABLES 5 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('support_devices','support_cases','support_sessions','support_actions','support_signals');"
assert_eq SUPPORT_SESSION_CAPABILITIES 2 "select count(*) from pg_constraint where conname in ('support_sessions_requested_caps_chk','support_sessions_approved_caps_chk');"

# 0058-0059: emergency mobile POS, retrospective camera inventory recovery, and canonical keyboard-wedge provenance.
assert_eq EMERGENCY_POS_RETRO_TABLES 5 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('retail_emergency_sales','retail_emergency_sale_lines','retail_retro_recovery_runs','retail_retro_camera_observations','retail_camera_edge_bindings');"
assert_eq EMERGENCY_POS_RETRO_CONSTRAINTS 3 "select count(*) from pg_constraint where conname in ('retail_emergency_sales_ref_uq','retail_retro_recovery_window_ck','retail_retro_observation_uq');"
assert_eq EMERGENCY_POS_SOURCE_KIND_CONSTRAINT 1 "select count(*) from pg_constraint where conname='retail_emergency_sales_source_kind_chk';"

# 0060: tenant-scoped AI business service actions and idempotent approval handoff.
assert_eq AI_BUSINESS_SERVICE_ACTION_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='ai_business_service_actions';"
assert_eq AI_BUSINESS_SERVICE_ACTION_COLUMNS 7 "select count(*) from information_schema.columns where table_schema='public' and table_name='ai_business_service_actions' and column_name in ('tenant_id','service_id','action_mode','execution_policy','status','approval_required','idempotency_key');"
assert_eq AI_BUSINESS_SERVICE_ACTION_UNIQUE 1 "select count(*) from pg_constraint where conrelid='ai_business_service_actions'::regclass and contype='u' and pg_get_constraintdef(oid) like '%(tenant_id, idempotency_key)%';"

# 0061 + 0063: tenant-scoped adaptive spatial capture, measurements, quality and gap-audit gates.
assert_eq SMART_CAPTURE_TABLES 5 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('smart_capture_sessions','smart_capture_items','smart_capture_zones','smart_capture_spatial_tasks','smart_capture_camera_findings');"
assert_eq SMART_CAPTURE_SESSION_COLUMNS 8 "select count(*) from information_schema.columns where table_schema='public' and table_name='smart_capture_sessions' and column_name in ('discovery_status','structure_confirmed','spatial_coverage_percent','measurement_percent','gap_audit_percent','readiness_percent','discovery_report','final_report');"
assert_eq SMART_CAPTURE_ZONE_AUDIT_COLUMNS 7 "select count(*) from information_schema.columns where table_schema='public' and table_name='smart_capture_zones' and column_name in ('audit_status','audit_round','audit_report','length_m','width_m','height_m','area_m2');"
assert_eq SMART_CAPTURE_TASK_QUALITY_COLUMNS 4 "select count(*) from information_schema.columns where table_schema='public' and table_name='smart_capture_spatial_tasks' and column_name in ('content_sha256','quality_status','quality_score','quality_reason');"
assert_eq SMART_CAPTURE_AUDIT_CONSTRAINTS 4 "select count(*) from pg_constraint where conname in ('smart_capture_zones_audit_status_ck','smart_capture_zones_audit_round_ck','smart_capture_spatial_tasks_quality_status_ck','smart_capture_spatial_tasks_quality_score_ck');"

# 0062: tenant-safe operations orchestration persistence and immutable audit.
assert_eq OPERATIONS_ORCHESTRATOR_TABLES 4 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('operations_transactions','operations_idempotency','operations_audit_events','operations_outbox');"
assert_eq OPERATIONS_IDEMPOTENCY_TENANT_KEY 1 "select count(*) from pg_constraint where conrelid='operations_idempotency'::regclass and contype='p' and pg_get_constraintdef(oid) like '%(tenant_id, idempotency_key)%';"
assert_eq OPERATIONS_TRANSACTION_TENANT_KEY 1 "select count(*) from pg_constraint where conrelid='operations_transactions'::regclass and conname='operations_transactions_tenant_transaction_uq' and contype='u';"
assert_eq OPERATIONS_TENANT_FOREIGN_KEYS 3 "select count(*) from pg_constraint where conname in ('operations_idempotency_transaction_fk','operations_audit_events_transaction_fk','operations_outbox_transaction_fk') and pg_get_constraintdef(oid) like '%FOREIGN KEY (tenant_id, transaction_id)%REFERENCES operations_transactions(tenant_id, transaction_id)%';"
assert_eq OPERATIONS_STATE_CHECK 1 "select count(*) from pg_constraint where conrelid='operations_transactions'::regclass and conname='operations_transactions_state_check' and convalidated=true;"
assert_eq OPERATIONS_AUDIT_APPEND_ONLY 1 "select count(*) from pg_trigger where not tgisinternal and tgname='operations_audit_events_immutable';"
assert_eq OPERATIONS_OUTBOX_PENDING_INDEX 1 "select count(*) from pg_indexes where schemaname='public' and indexname='operations_outbox_unprocessed_idx';"

assert_eq SITE_DEVICE_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='tenant_devices';"
assert_eq CAPTURE_SITE_FK 1 "select count(*) from pg_constraint where conname='smart_capture_branch_tenant_fk';"

# 0065: tenant-scoped operational alerts derived from real source records.
assert_eq OPERATIONAL_ALERT_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='tenant_operational_alerts';"
assert_eq OPERATIONAL_ALERT_TENANT_KEY 1 "select count(*) from pg_constraint where conname='tenant_operational_alerts_tenant_key_uq';"
assert_eq OPERATIONAL_ALERT_SITE_FK 1 "select count(*) from pg_constraint where conname='tenant_operational_alerts_branch_fk';"

# 0066: tenant/user-bound native mobile push registrations.
assert_eq NATIVE_MOBILE_DEVICE_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='native_mobile_devices';"
assert_eq NATIVE_MOBILE_DEVICE_TOKEN_KEY 1 "select count(*) from pg_constraint where conname='native_mobile_devices_app_token_uq';"
assert_eq NATIVE_MOBILE_DEVICE_TENANT_USER_INDEX 1 "select count(*) from pg_indexes where schemaname='public' and indexname='native_mobile_devices_tenant_user_idx';"

# 0067: owner-only preventive maintenance; tenant-qualified storage and one open order per plan.
assert_eq OWNER_MAINTENANCE_TABLES 3 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('factory_maintenance_assets','factory_maintenance_plans','factory_maintenance_work_orders');"
assert_eq OWNER_MAINTENANCE_DEDUP 1 "select count(*) from pg_indexes where schemaname='public' and indexname='factory_maintenance_one_open_plan_idx' and indexdef like 'CREATE UNIQUE INDEX%';"

# 0068: evidence-bound sensor observations and durable capability task effects.
assert_eq EVIDENCE_SENSOR_TABLES 4 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('hrb_sensor_policies','hrb_sensor_readings','hrb_evidence_jobs','hrb_sensor_breach_episodes');"
assert_eq EVIDENCE_IMMUTABILITY_TRIGGERS 3 "select count(*) from pg_trigger where not tgisinternal and tgname in ('hrb_sensor_readings_immutable','hrb_sensor_readings_no_truncate','trust_ledger_no_truncate') and tgrelid in ('public.hrb_sensor_readings'::regclass,'public.trust_ledger_entries'::regclass);"
assert_eq EVIDENCE_TENANT_PROOF_FKS 3 "select count(*) from pg_constraint where contype='f' and conrelid in ('public.hrb_sensor_readings'::regclass,'public.hrb_evidence_jobs'::regclass,'public.hrb_sensor_breach_episodes'::regclass) and pg_get_constraintdef(oid) like '%FOREIGN KEY (tenant_id, proof_entry_id)%REFERENCES trust_ledger_entries(tenant_id, entry_id)%';"
assert_eq EVIDENCE_JOB_RETRY_COLUMNS 3 "select count(*) from information_schema.columns where table_schema='public' and table_name='hrb_evidence_jobs' and column_name in ('attempt_count','next_attempt_at','last_failure_code');"

# 0069: tenant-bound one-time invitations and bounded live signaling.
assert_eq SITE_LIVE_TABLES 2 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('site_live_links','site_live_signals');"
assert_eq SITE_LIVE_TENANT_FKS 2 "select count(*) from pg_constraint where contype='f' and conrelid in ('public.site_live_links'::regclass,'public.site_live_signals'::regclass) and pg_get_constraintdef(oid) like '%FOREIGN KEY (tenant_id,%';"

# 0070: safe retry identity for tenant-scoped goods receipts.
assert_eq RETAIL_RECEIPT_IDEMPOTENCY_COLUMN 1 "select count(*) from information_schema.columns where table_schema='public' and table_name='retail_goods_receipts' and column_name='idempotency_key' and data_type='uuid';"
assert_eq RETAIL_RECEIPT_IDEMPOTENCY_INDEX 1 "select count(*) from pg_indexes where schemaname='public' and tablename='retail_goods_receipts' and indexname='retail_goods_receipts_tenant_idempotency_uq' and indexdef like 'CREATE UNIQUE INDEX%WHERE (idempotency_key IS NOT NULL)%';"

# 0071: tenant-bound official WhatsApp Business account mapping and encrypted inbox.
assert_eq WHATSAPP_BUSINESS_TABLES 2 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('whatsapp_business_accounts','whatsapp_webhook_events');"
assert_eq WHATSAPP_ACCOUNT_CONSTRAINTS 5 "select count(*) from pg_constraint where conname in ('whatsapp_business_accounts_status_check','whatsapp_business_accounts_waba_digits_check','whatsapp_business_accounts_phone_digits_check','whatsapp_business_accounts_phone_unique','whatsapp_business_accounts_tenant_identity_unique');"
assert_eq WHATSAPP_EVENT_CONSTRAINTS 3 "select count(*) from pg_constraint where conname in ('whatsapp_webhook_events_kind_check','whatsapp_webhook_events_status_check','whatsapp_webhook_events_identity');"
assert_eq WHATSAPP_TENANT_FOREIGN_KEYS 2 "select count(*) from pg_constraint where conname in ('whatsapp_business_accounts_tenant_id_fkey','whatsapp_webhook_events_tenant_id_fkey') and contype='f';"
assert_eq WHATSAPP_PHONE_FOREIGN_KEY 1 "select count(*) from pg_constraint where conname='whatsapp_webhook_events_phone_number_id_fkey' and contype='f';"
assert_eq WHATSAPP_ENCRYPTED_CONTENT_COLUMN 1 "select count(*) from information_schema.columns where table_schema='public' and table_name='whatsapp_webhook_events' and column_name='content_encrypted' and data_type='text';"
assert_eq WHATSAPP_INBOX_INDEXES 3 "select count(*) from pg_indexes where schemaname='public' and indexname in ('whatsapp_business_accounts_tenant_idx','whatsapp_webhook_events_inbox_idx','whatsapp_webhook_events_conversation_idx');"

# 0078: database-enforced tenant/WABA/phone identity and webhook digest format.
assert_eq WHATSAPP_EVENT_IDENTITY_FOREIGN_KEY 1 "select count(*) from pg_constraint where conrelid='whatsapp_webhook_events'::regclass and conname='whatsapp_webhook_events_account_identity_fk' and contype='f' and convalidated=true and pg_get_constraintdef(oid) like '%FOREIGN KEY (tenant_id, waba_id, phone_number_id)%REFERENCES whatsapp_business_accounts(tenant_id, waba_id, phone_number_id)%';"
assert_eq WHATSAPP_EVENT_PAYLOAD_DIGEST 1 "select count(*) from pg_constraint where conrelid='whatsapp_webhook_events'::regclass and conname='whatsapp_webhook_events_payload_digest_ck' and contype='c' and convalidated=true;"

# 0079: crash-recoverable recording deletion lease with database lifecycle proof.
assert_eq SITE_RECORDING_DELETE_LEASE_COLUMN 1 "select count(*) from information_schema.columns where table_schema='public' and table_name='site_live_recordings' and column_name='delete_claimed_at' and data_type='timestamp with time zone';"
assert_eq SITE_RECORDING_DELETE_LEASE_CONSTRAINT 1 "select count(*) from pg_constraint where conrelid='site_live_recordings'::regclass and conname='site_live_recordings_lifecycle_ck' and contype='c' and convalidated=true;"
assert_eq SITE_RECORDING_DELETE_LEASE_INDEX 1 "select count(*) from pg_indexes where schemaname='public' and tablename='site_live_recordings' and indexname='site_live_recordings_delete_claim_idx';"

# 0072: tenant-scoped operational assets and an append-only movement log.
assert_eq OPERATIONAL_ASSET_TABLES 2 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('assets','asset_movements');"
assert_eq OPERATIONAL_ASSET_COLUMNS 5 "select count(*) from information_schema.columns where table_schema='public' and table_name='assets' and column_name in ('asset_number','asset_type','plate','status','location');"
assert_eq OPERATIONAL_ASSET_NUMBER_UNIQUE 1 "select count(*) from pg_constraint where conname='assets_tenant_number_uq';"
assert_eq OPERATIONAL_ASSET_MOVEMENT_APPEND_ONLY 1 "select count(*) from pg_trigger where not tgisinternal and tgname='asset_movements_append_only_guard' and tgrelid='public.asset_movements'::regclass;";

# 0072: tenant/site/zone device inventory with declaration-versus-probe truth.
assert_eq DEVICE_INVENTORY_EVIDENCE_COLUMNS 6 "select count(*) from information_schema.columns where table_schema='public' and table_name='tenant_devices' and column_name in ('zone_id','supplier_name','capabilities','capability_source','protocol_status','protocol_verified_at');"
assert_eq DEVICE_INVENTORY_TRUTH_CONSTRAINTS 5 "select count(*) from pg_constraint where conname in ('tenant_devices_capabilities_array_ck','tenant_devices_capability_source_ck','tenant_devices_protocol_status_ck','tenant_devices_protocol_time_ck','tenant_devices_zone_tenant_fk');"
assert_eq DEVICE_ZONE_SCOPE_TRIGGER 1 "select count(*) from pg_trigger where not tgisinternal and tgname='tenant_devices_zone_scope_trg' and tgrelid='public.tenant_devices'::regclass;"

# 0073: tenant-bound, expiring, single-use Smart Capture QR invitations.
assert_eq SMART_CAPTURE_INVITE_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='smart_capture_invites';"
assert_eq SMART_CAPTURE_INVITE_CONSTRAINTS 5 "select count(*) from pg_constraint where conrelid='smart_capture_invites'::regclass and conname in ('smart_capture_invites_tenant_session_fk','smart_capture_invites_expiry_ck','smart_capture_invites_redeemed_actor_ck','smart_capture_invites_revoked_actor_ck','smart_capture_invites_terminal_state_ck');"

# 0074: tenant/actor-bound native multipart upload resume sessions.
assert_eq SMART_CAPTURE_MULTIPART_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='smart_capture_upload_sessions';"
assert_eq SMART_CAPTURE_MULTIPART_CONSTRAINTS 4 "select count(*) from pg_constraint where conrelid='smart_capture_upload_sessions'::regclass and conname in ('smart_capture_upload_sessions_session_fk','smart_capture_upload_sessions_lifecycle_ck','smart_capture_upload_sessions_expiry_ck','smart_capture_upload_sessions_tenant_key_ck');"
assert_eq SMART_CAPTURE_MULTIPART_ACTIVE_TASK_UQ 1 "select count(*) from pg_indexes where schemaname='public' and indexname='smart_capture_upload_sessions_active_task_uq' and indexdef like 'CREATE UNIQUE INDEX%';"

# 0075: verified, tenant-bound site recording archive and bounded retention lifecycle.
assert_eq SITE_RECORDING_ARCHIVE_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='site_live_recordings';"
assert_eq SITE_RECORDING_ARCHIVE_CONSTRAINTS 6 "select count(*) from pg_constraint where conrelid='site_live_recordings'::regclass and conname in ('site_live_recordings_link_fk','site_live_recordings_branch_fk','site_live_recordings_tenant_key_ck','site_live_recordings_lifecycle_ck','site_live_recordings_expiry_ck','site_live_recordings_pkey');"
assert_eq SITE_RECORDING_RETENTION_INDEX 1 "select count(*) from pg_indexes where schemaname='public' and indexname='site_live_recordings_retention_idx';"

# 0076: tenant/device-admitted persistent sensor event inbox.
assert_eq SENSOR_EVENT_INBOX_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='sensor_event_inbox';"
assert_eq SENSOR_EVENT_INBOX_CONSTRAINTS 7 "select count(*) from pg_constraint where conrelid='sensor_event_inbox'::regclass and conname in ('sensor_event_inbox_pkey','sensor_event_inbox_digest_ck','sensor_event_inbox_event_type_ck','sensor_event_inbox_protocol_ck','sensor_event_inbox_quality_ck','sensor_event_inbox_attempts_ck','sensor_event_inbox_published_attempt_ck');"
assert_eq SENSOR_EVENT_DEVICE_SCOPE_TRIGGER 1 "select count(*) from pg_trigger where not tgisinternal and tgname='sensor_event_device_scope_trg' and tgrelid='public.sensor_event_inbox'::regclass;"
# 0080: admission remains closed after tenant or site deactivation in both runtime and DB paths.
assert_eq SENSOR_EVENT_ACTIVE_TENANT_SCOPE 1 "select case when pg_get_functiondef('enforce_sensor_event_device_scope()'::regprocedure) like '%JOIN tenants AS tenant%' and pg_get_functiondef('enforce_sensor_event_device_scope()'::regprocedure) like '%tenant.is_active = true%' then 1 else 0 end;"
assert_eq SENSOR_EVENT_ACTIVE_SITE_SCOPE 1 "select case when pg_get_functiondef('enforce_sensor_event_device_scope()'::regprocedure) like '%JOIN branches AS branch%' and pg_get_functiondef('enforce_sensor_event_device_scope()'::regprocedure) like '%branch.is_active = true%' then 1 else 0 end;"
assert_eq SENSOR_EVENT_PENDING_INDEX 1 "select count(*) from pg_indexes where schemaname='public' and indexname='sensor_event_inbox_pending_idx';"


# 0077: tenant/connection-scoped synthetic commerce review inbox.
assert_eq COMMERCE_ORDER_INBOX_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='commerce_order_inbox';"
assert_eq COMMERCE_ORDER_INBOX_CONSTRAINTS 9 "select count(*) from pg_constraint where conrelid='commerce_order_inbox'::regclass and conname in ('commerce_order_inbox_event_uq','commerce_order_inbox_provider_ck','commerce_order_inbox_contract_ck','commerce_order_inbox_digest_ck','commerce_order_inbox_state_ck','commerce_order_inbox_inventory_ck','commerce_order_inbox_accounting_ck','commerce_order_inbox_payment_ck','commerce_order_inbox_source_ck');"
assert_eq COMMERCE_ORDER_INBOX_SCOPE_TRIGGER 1 "select count(*) from pg_trigger where not tgisinternal and tgname='commerce_order_inbox_scope_trg' and tgrelid='public.commerce_order_inbox'::regclass;"
assert_eq COMMERCE_ORDER_INBOX_REVIEW_INDEX 1 "select count(*) from pg_indexes where schemaname='public' and indexname='commerce_order_inbox_review_idx';"

# 0081: require tenant-qualified employees and distinct request / business keys.
assert_eq HR_CASE_TABLE 1 "select count(*) from information_schema.tables where table_schema='public' and table_name='hr_case_files' and table_type='BASE TABLE';"
assert_eq HR_CASE_COLUMNS 18 "select count(*) from information_schema.columns where table_schema='public' and table_name='hr_case_files' and column_name in ('id','tenant_id','request_id','kind','title','scheduled_on','employee_id','candidate_ref','phase','revision','note','score','minutes','recommendation','created_by','updated_by','created_at','updated_at');"
assert_eq HR_CASE_REQUEST_KEY 1 "select count(*) from pg_constraint where conrelid='public.hr_case_files'::regclass and conname='hr_cases_request_uq' and contype='u' and pg_get_constraintdef(oid)='UNIQUE (tenant_id, request_id)';"
assert_eq HR_CASE_EMPLOYEE_SCOPE 1 "select count(*) from pg_constraint where conrelid='public.hr_case_files'::regclass and confrelid='public.employees'::regclass and conname='hr_cases_employee_scope_fk' and contype='f' and convalidated and pg_get_constraintdef(oid) like 'FOREIGN KEY (tenant_id, employee_id) REFERENCES %employees(tenant_id, id) ON DELETE RESTRICT%';"
assert_eq HR_CASE_TENANT_FK 1 "select count(*) from pg_constraint where conrelid='public.hr_case_files'::regclass and confrelid='public.tenants'::regclass and contype='f' and convalidated and pg_get_constraintdef(oid) like 'FOREIGN KEY (tenant_id) REFERENCES %tenants(id) ON DELETE RESTRICT%';"
assert_eq HR_CASE_EVIDENCE_CHECKS 6 "select count(*) from pg_constraint where conrelid='public.hr_case_files'::regclass and contype='c' and convalidated and conname in ('hr_cases_employee_id_ck','hr_cases_candidate_ref_ck','hr_cases_note_ck','hr_cases_score_ck','hr_cases_minutes_ck','hr_cases_recommendation_ck');"
assert_eq HR_CASE_DISTINCT_RECORDS 2 "select count(*) from pg_index i join pg_class c on c.oid=i.indexrelid where i.indrelid='public.hr_case_files'::regclass and i.indisunique and i.indisvalid and i.indpred is not null and c.relname in ('hr_cases_by_employee','hr_cases_by_candidate') and pg_get_indexdef(i.indexrelid) like '%(tenant_id,%' and pg_get_expr(i.indpred,i.indrelid) like '%cancelled%';"
assert_eq HR_CASE_PAGE_INDEX 1 "select count(*) from pg_indexes where schemaname='public' and tablename='hr_case_files' and indexname='hr_cases_by_page';"

printf 'LATEST_CANONICAL_MIGRATIONS=PASS\nRETAIL_CLOSURE_SCHEMA=PASS\nSUPPORT_BRIDGE_SCHEMA=PASS\nEMERGENCY_POS_RETRO_SCHEMA=PASS\nEMERGENCY_POS_SOURCE_KIND=PASS\nAI_BUSINESS_SERVICES_SCHEMA=PASS\nOPERATIONS_ORCHESTRATOR_SCHEMA=PASS\nSMART_CAPTURE_SPATIAL_SCHEMA=PASS\nNATIVE_MOBILE_DEVICE_SCHEMA=PASS\nOWNER_MAINTENANCE_SCHEMA=PASS\nHR_CASES_SCHEMA=PASS\nLATEST_SCHEMA_THROUGH=0081\n'
