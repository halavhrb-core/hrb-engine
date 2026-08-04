CREATE TABLE `service_catalog` (
  `service_key` varchar(128) PRIMARY KEY, `name_ar` varchar(200) NOT NULL, `name_en` varchar(200) NOT NULL,
  `required_permission` varchar(128) NOT NULL, `provider_kind` varchar(32), `requirements` json,
  `estimated_cost` json, `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE `tenant_services` (
  `tenant_id` varchar(64) NOT NULL, `service_key` varchar(128) NOT NULL, `status` enum('AVAILABLE','ENABLED','NEEDS_SETUP','NEEDS_CONNECTOR','NEEDS_SUBSCRIPTION','DISABLED','FORBIDDEN') NOT NULL,
  `provider_id` varchar(128), `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`, `service_key`), CONSTRAINT `tenant_services_catalog_fk` FOREIGN KEY (`service_key`) REFERENCES `service_catalog` (`service_key`)
);
CREATE TABLE `provider_registry` (
  `provider_id` varchar(128) PRIMARY KEY, `kind` varchar(32) NOT NULL, `adapter` varchar(128) NOT NULL,
  `secret_ref` varchar(512), `enabled` boolean NOT NULL DEFAULT false, `priority` int NOT NULL DEFAULT 100,
  `timeout_ms` int NOT NULL DEFAULT 5000, `max_attempts` int NOT NULL DEFAULT 2, `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE `service_usage_ledger` (
  `id` bigint AUTO_INCREMENT PRIMARY KEY, `tenant_id` varchar(64) NOT NULL, `user_id` varchar(64) NOT NULL,
  `job_id` varchar(128) NOT NULL, `provider_id` varchar(128) NOT NULL, `quantity` decimal(18,6) NOT NULL,
  `unit` varchar(32) NOT NULL, `cost_minor` bigint NOT NULL, `currency` char(3) NOT NULL, `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `usage_tenant_created_idx` (`tenant_id`, `created_at`)
);
CREATE TABLE `subscription_requirements` (
  `id` bigint AUTO_INCREMENT PRIMARY KEY, `tenant_id` varchar(64) NOT NULL, `service_key` varchar(128) NOT NULL,
  `provider_kind` varchar(32) NOT NULL, `status` enum('OPEN','SUBMITTED','FULFILLED','REJECTED') NOT NULL DEFAULT 'OPEN',
  `requested_by` varchar(64) NOT NULL, `notes` text, `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `subscription_tenant_status_idx` (`tenant_id`, `status`)
);
