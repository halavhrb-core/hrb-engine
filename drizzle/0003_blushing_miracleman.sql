CREATE TABLE `dead_letter_queue` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenantId` varchar(64) NOT NULL DEFAULT 'default',
	`messageId` varchar(128) NOT NULL,
	`queue` varchar(128) NOT NULL,
	`payload` json NOT NULL,
	`errorMessage` text,
	`errorCode` varchar(64),
	`attemptCount` int NOT NULL DEFAULT 0,
	`maxAttempts` int NOT NULL DEFAULT 3,
	`status` enum('pending','retrying','resolved','abandoned') NOT NULL DEFAULT 'pending',
	`resolvedBy` varchar(64),
	`resolvedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `dead_letter_queue_id` PRIMARY KEY(`id`),
	CONSTRAINT `dead_letter_queue_messageId_unique` UNIQUE(`messageId`)
);
--> statement-breakpoint
CREATE TABLE `ilm_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenantId` varchar(64) NOT NULL DEFAULT 'default',
	`eventType` varchar(128) NOT NULL,
	`entityType` varchar(64) NOT NULL,
	`entityId` varchar(128) NOT NULL,
	`fromState` varchar(64),
	`toState` varchar(64) NOT NULL,
	`triggeredBy` varchar(64) NOT NULL,
	`metadata` json,
	`retentionDays` int NOT NULL DEFAULT 2555,
	`expiresAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ilm_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sensitive_data_audit` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenantId` varchar(64) NOT NULL DEFAULT 'default',
	`fieldPath` varchar(256) NOT NULL,
	`classification` enum('PII','FINANCIAL','HEALTH','LEGAL','CONFIDENTIAL') NOT NULL,
	`accessedBy` varchar(64) NOT NULL,
	`accessType` enum('READ','WRITE','DELETE','EXPORT') NOT NULL,
	`ipAddress` varchar(45),
	`purpose` text,
	`encryptionAlgo` varchar(32) DEFAULT 'AES-256-GCM',
	`masked` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sensitive_data_audit_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `system_contracts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenantId` varchar(64) NOT NULL DEFAULT 'default',
	`contractId` varchar(128) NOT NULL,
	`provider` varchar(64) NOT NULL,
	`consumer` varchar(64) NOT NULL,
	`version` varchar(16) NOT NULL DEFAULT '1.0.0',
	`schemaPath` varchar(512),
	`status` enum('ACTIVE','DEPRECATED','DRAFT','BROKEN') NOT NULL DEFAULT 'DRAFT',
	`lastValidatedAt` timestamp,
	`validationErrors` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `system_contracts_id` PRIMARY KEY(`id`),
	CONSTRAINT `system_contracts_contractId_unique` UNIQUE(`contractId`)
);
