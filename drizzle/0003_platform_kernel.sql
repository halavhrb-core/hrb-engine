CREATE TABLE `addons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`nameAr` varchar(255) NOT NULL,
	`nameEn` varchar(255),
	`addonType` enum('module','integration','device','ai','workflow','report','compliance') NOT NULL,
	`description` text,
	`priceMonthlySar` double DEFAULT 0,
	`configSchema` json,
	`status` enum('active','inactive','dead_seed') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `addons_id` PRIMARY KEY(`id`),
	CONSTRAINT `addons_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `dead_seeds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(100) NOT NULL,
	`nameAr` varchar(255) NOT NULL,
	`seedType` enum('code','contract','reservation') NOT NULL,
	`roomCode` varchar(64),
	`status` enum('reserved','flag_off','ready','activated','rejected') NOT NULL DEFAULT 'reserved',
	`activationCriteria` json,
	`riskNotes` text,
	`ownerUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `dead_seeds_id` PRIMARY KEY(`id`),
	CONSTRAINT `dead_seeds_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `evidence_links` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenantId` int NOT NULL,
	`evidenceId` int NOT NULL,
	`entityType` varchar(100) NOT NULL,
	`entityId` int NOT NULL,
	`required` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `evidence_links_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evidence_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenantId` int NOT NULL,
	`evidenceType` enum('document','image','audio','video','barcode','qr','gps','signature','api_payload') NOT NULL,
	`storagePath` varchar(500),
	`contentHash` varchar(128),
	`capturedLat` double,
	`capturedLng` double,
	`capturedAt` timestamp,
	`source` varchar(100),
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `evidence_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `package_addons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`packageId` int NOT NULL,
	`addonId` int NOT NULL,
	`included` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `package_addons_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `packages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`serviceId` int NOT NULL,
	`code` varchar(64) NOT NULL,
	`nameAr` varchar(255) NOT NULL,
	`nameEn` varchar(255),
	`priceMonthlySar` double DEFAULT 0,
	`limits` json,
	`features` json,
	`status` enum('active','inactive','archived') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `packages_id` PRIMARY KEY(`id`),
	CONSTRAINT `packages_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `room_registry` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`nameAr` varchar(255) NOT NULL,
	`nameEn` varchar(255),
	`roomNumber` int NOT NULL,
	`status` enum('planned','seed','active','disabled','archived') NOT NULL DEFAULT 'planned',
	`kernelBoundary` json,
	`config` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `room_registry_id` PRIMARY KEY(`id`),
	CONSTRAINT `room_registry_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `services` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`nameAr` varchar(255) NOT NULL,
	`nameEn` varchar(255),
	`category` enum('logistics','spare_parts','ecommerce','accounting','inventory','assets','agriculture','ops','documents','ai') NOT NULL,
	`description` text,
	`status` enum('active','inactive','dead_seed') NOT NULL DEFAULT 'active',
	`config` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `services_id` PRIMARY KEY(`id`),
	CONSTRAINT `services_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `tenant_enabled_modules` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenantId` int NOT NULL,
	`moduleCode` varchar(100) NOT NULL,
	`sourceType` enum('service','package','addon','integration','dead_seed') NOT NULL,
	`sourceId` int,
	`enabled` boolean NOT NULL DEFAULT true,
	`config` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tenant_enabled_modules_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tenant_subscriptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tenantId` int NOT NULL,
	`serviceId` int NOT NULL,
	`packageId` int NOT NULL,
	`status` enum('trial','active','past_due','suspended','cancelled') NOT NULL DEFAULT 'trial',
	`startsAt` timestamp NOT NULL DEFAULT (now()),
	`endsAt` timestamp,
	`billingCycle` enum('monthly','quarterly','yearly') NOT NULL DEFAULT 'monthly',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tenant_subscriptions_id` PRIMARY KEY(`id`)
);
