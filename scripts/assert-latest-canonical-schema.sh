#!/usr/bin/env bash
set -Eeuo pipefail

# Verifies the canonical schema introduced after 0036. This script never mutates
# PostgreSQL; it is called by the canonical deploy gate after migrations have
# already been applied to the disposable clone and, only after all gates pass,
# to production.

DB_USER="${1:?DB user required}"
TARGET_DB="${2:?target database required}"

q() {
  docker exec hrb-postgres psql -X -U "$DB_USER" -d "$TARGET_DB" -Atqc "$1"
}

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

# 0072: tenant-scoped operational assets and an append-only movement log.
assert_eq OPERATIONAL_ASSET_TABLES 2 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('assets','asset_movements');"
assert_eq OPERATIONAL_ASSET_COLUMNS 5 "select count(*) from information_schema.columns where table_schema='public' and table_name='assets' and column_name in ('asset_number','asset_type','plate','status','location');"
assert_eq OPERATIONAL_ASSET_NUMBER_UNIQUE 1 "select count(*) from pg_constraint where conname='assets_tenant_number_uq';"
assert_eq OPERATIONAL_ASSET_MOVEMENT_APPEND_ONLY 1 "select count(*) from pg_trigger where not tgisinternal and tgname='asset_movements_append_only_guard' and tgrelid='public.asset_movements'::regclass;";

# 0073: all three OTP clocks must preserve time zones, including the nullable consumption timestamp.
assert_eq OTP_TIMESTAMPTZ_COLUMNS 3 "select count(*) from information_schema.columns where table_schema='public' and table_name='otp_codes' and data_type='timestamp with time zone' and ((column_name='created_at' and is_nullable='NO' and column_default='now()') or (column_name='expires_at' and is_nullable='NO') or (column_name='used_at' and is_nullable='YES'));"

# 0074: verify the identity bindings and challenge limits, not just table existence.
assert_eq PHONE_LOGIN_TABLES 2 "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and table_name in ('verified_phone_logins','phone_login_challenges');"
assert_eq PHONE_LOGIN_BINDING_COLUMNS 4 "select count(*) from information_schema.columns where table_schema='public' and table_name='verified_phone_logins' and is_nullable='NO' and (column_name,udt_name) in (('user_id','int4'),('tenant_id','varchar'),('phone_hash','bpchar'),('verified_at','timestamptz'));"
assert_eq PHONE_LOGIN_CHALLENGE_COLUMNS 9 "select count(*) from information_schema.columns where table_schema='public' and table_name='phone_login_challenges' and is_nullable='NO' and (column_name,udt_name) in (('request_id','uuid'),('purpose','varchar'),('user_id','int4'),('tenant_id','varchar'),('phone_hash','bpchar'),('ip_hash','bpchar'),('created_at','timestamptz'),('attempts','int2'),('state','varchar'));"
assert_eq PHONE_LOGIN_HASH_WIDTHS 3 "select count(*) from information_schema.columns where table_schema='public' and character_maximum_length=64 and (table_name,column_name) in (('verified_phone_logins','phone_hash'),('phone_login_challenges','phone_hash'),('phone_login_challenges','ip_hash'));"
assert_eq PHONE_LOGIN_KEYS 3 "select count(*) from pg_constraint where convalidated and ((conrelid='public.verified_phone_logins'::regclass and pg_get_constraintdef(oid) in ('PRIMARY KEY (user_id)','UNIQUE (phone_hash)')) or (conrelid='public.phone_login_challenges'::regclass and pg_get_constraintdef(oid)='PRIMARY KEY (request_id)'));"
assert_eq PHONE_LOGIN_FOREIGN_KEYS 4 "select count(*) from pg_constraint where contype='f' and convalidated and (conrelid,confdeltype) in (('public.verified_phone_logins'::regclass,'r'),('public.phone_login_challenges'::regclass,'c')) and ((confrelid='public.users'::regclass and pg_get_constraintdef(oid) like 'FOREIGN KEY (user_id) REFERENCES %(id) ON DELETE %') or (confrelid='public.tenants'::regclass and pg_get_constraintdef(oid) like 'FOREIGN KEY (tenant_id) REFERENCES %(id) ON DELETE %'));"
assert_eq PHONE_LOGIN_CHECKS 6 "select count(*) from pg_constraint where contype='c' and convalidated and ((conrelid='public.verified_phone_logins'::regclass and conname='verified_phone_logins_phone_hash_check') or (conrelid='public.phone_login_challenges'::regclass and conname in ('phone_login_challenges_purpose_check','phone_login_challenges_phone_hash_check','phone_login_challenges_ip_hash_check','phone_login_challenges_attempts_check','phone_login_challenges_state_check')));"
assert_eq PHONE_LOGIN_RATE_INDEXES 4 "select count(*) from pg_indexes where schemaname='public' and tablename='phone_login_challenges' and ((indexname='phone_login_recent_phone' and indexdef like '%(phone_hash, created_at)') or (indexname='phone_login_recent_ip' and indexdef like '%(ip_hash, created_at)') or (indexname='phone_login_recent_user' and indexdef like '%(user_id, created_at)') or (indexname='phone_login_cleanup' and indexdef like '%(created_at)'));"
assert_eq PHONE_LOGIN_ACTIVE_UNIQUE 2 "select count(*) from pg_index where indrelid='public.phone_login_challenges'::regclass and indisunique and indisvalid and indnkeyatts=1 and (indexrelid,pg_get_indexdef(indexrelid,1,true)) in (('public.phone_login_one_active_number'::regclass,'phone_hash'),('public.phone_login_one_active_user'::regclass,'user_id')) and translate(replace(pg_get_expr(indpred,indrelid),'::text',''),'()','')='state <> ''spent''';"

# 0075: verify one sealed grant per owner and the expiring consent challenge.
assert_eq MADAR_GOOGLE_LINK_COLUMNS 6 "select count(*) from information_schema.columns where table_schema='public' and table_name='madar_owner_google_links' and (column_name,udt_name) in (('owner_id','int4'),('version','uuid'),('sealed_grant','text'),('pending_digest','bpchar'),('pending_until','timestamptz'),('changed_at','timestamptz'));"
assert_eq MADAR_GOOGLE_LINK_KEYS 2 "select count(*) from pg_constraint where conrelid='public.madar_owner_google_links'::regclass and convalidated and pg_get_constraintdef(oid) in ('PRIMARY KEY (owner_id)','FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE');"
assert_eq MADAR_GOOGLE_LINK_CHECKS 4 "select count(*) from pg_constraint where conrelid='public.madar_owner_google_links'::regclass and contype='c' and convalidated;"

# 0076: local customer recognition stores identifier hashes and manual establishment records only.
assert_eq CUSTOMER_RECOGNITION_TABLES 3 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('customer_recognitions','establishment_summaries','establishment_activities');"
assert_eq CUSTOMER_RECOGNITION_HASH_UNIQUE 1 "select count(*) from pg_constraint where conname='customer_recognitions_tenant_hash_uq';"
assert_eq ESTABLISHMENT_SUMMARY_UNVERIFIED 1 "select count(*) from pg_constraint where conname='establishment_summaries_unverified_chk';"


# 0077: platform subscription vault. No production rows are inserted by this migration.
assert_eq SUBSCRIPTION_VAULT_TABLES 3 "select count(*) from information_schema.tables where table_schema='public' and table_name in ('subscription_items','subscription_sync_receipts','subscription_spend_approvals');"
assert_eq SUBSCRIPTION_VAULT_ITEM_UNIQUE 1 "select count(*) from pg_constraint where conname='subscription_items_slug_uq';"
assert_eq SUBSCRIPTION_VAULT_RECEIPT_HASH_UNIQUE 1 "select count(*) from pg_constraint where conname='subscription_sync_receipts_raw_hash_uq';"
assert_eq SUBSCRIPTION_VAULT_SPEND_KEY_UNIQUE 1 "select count(*) from pg_constraint where conname='subscription_spend_approvals_key_uq';"

printf 'LATEST_CANONICAL_MIGRATIONS=PASS\nRETAIL_CLOSURE_SCHEMA=PASS\nSUPPORT_BRIDGE_SCHEMA=PASS\nEMERGENCY_POS_RETRO_SCHEMA=PASS\nEMERGENCY_POS_SOURCE_KIND=PASS\nAI_BUSINESS_SERVICES_SCHEMA=PASS\nOPERATIONS_ORCHESTRATOR_SCHEMA=PASS\nSMART_CAPTURE_SPATIAL_SCHEMA=PASS\nNATIVE_MOBILE_DEVICE_SCHEMA=PASS\nOWNER_MAINTENANCE_SCHEMA=PASS\nLATEST_SCHEMA_THROUGH=0077\n'

