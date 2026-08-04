CREATE TABLE `service_jobs` (
  `job_id` varchar(128) NOT NULL,
  `tenant_id` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `service_key` varchar(128) NOT NULL,
  `idempotency_key` varchar(128) NOT NULL,
  `status` enum('PENDING_APPROVAL','QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED') NOT NULL,
  `attempt` int NOT NULL DEFAULT 0,
  `max_attempts` int NOT NULL DEFAULT 3,
  `approval_id` varchar(128),
  `error_code` varchar(64),
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`, `job_id`),
  UNIQUE KEY `service_jobs_idempotency_uniq` (`tenant_id`, `service_key`, `idempotency_key`),
  INDEX `service_jobs_status_idx` (`tenant_id`, `status`, `updated_at`)
);

CREATE TABLE `service_audit_events` (
  `tenant_id` varchar(64) NOT NULL,
  `sequence` bigint NOT NULL,
  `actor_id` varchar(64) NOT NULL,
  `action` varchar(128) NOT NULL,
  `resource_type` varchar(64) NOT NULL,
  `resource_id` varchar(128) NOT NULL,
  `outcome` enum('ALLOWED','DENIED','FAILED') NOT NULL,
  `metadata` json,
  `previous_hash` char(64) NOT NULL,
  `event_hash` char(64) NOT NULL,
  `occurred_at` timestamp(6) NOT NULL,
  PRIMARY KEY (`tenant_id`, `sequence`),
  UNIQUE KEY `service_audit_hash_uniq` (`tenant_id`, `event_hash`)
);

