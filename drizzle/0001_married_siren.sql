CREATE TABLE `customers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`phone` varchar(20),
	`email` varchar(320),
	`city` varchar(50),
	`type` enum('individual','company') NOT NULL DEFAULT 'company',
	`totalOrders` int DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `customers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `employees` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`phone` varchar(20),
	`role` enum('driver','warehouse','admin','accountant') NOT NULL DEFAULT 'driver',
	`status` enum('active','leave','terminated') NOT NULL DEFAULT 'active',
	`salary` decimal(10,2),
	`vehicleId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `employees_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoiceNumber` varchar(30) NOT NULL,
	`customerId` int,
	`shipmentId` int,
	`amount` decimal(12,2) NOT NULL,
	`tax` decimal(10,2) DEFAULT '0',
	`status` enum('draft','sent','paid','overdue','cancelled') NOT NULL DEFAULT 'draft',
	`dueDate` timestamp,
	`paidAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `invoices_invoiceNumber_unique` UNIQUE(`invoiceNumber`)
);
--> statement-breakpoint
CREATE TABLE `shipments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`trackingNumber` varchar(30) NOT NULL,
	`customerId` int,
	`vehicleId` int,
	`driverId` int,
	`origin` varchar(100),
	`destination` varchar(100),
	`status` enum('pending','in_transit','delivered','cancelled','returned') NOT NULL DEFAULT 'pending',
	`weight` decimal(8,2),
	`value` decimal(12,2),
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`deliveredAt` timestamp,
	CONSTRAINT `shipments_id` PRIMARY KEY(`id`),
	CONSTRAINT `shipments_trackingNumber_unique` UNIQUE(`trackingNumber`)
);
--> statement-breakpoint
CREATE TABLE `spareParts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`partNumber` varchar(30),
	`category` varchar(50),
	`quantity` int DEFAULT 0,
	`unitPrice` decimal(10,2),
	`minStock` int DEFAULT 5,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `spareParts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `trips` (
	`id` int AUTO_INCREMENT NOT NULL,
	`vehicleId` int,
	`driverId` int,
	`origin` varchar(100),
	`destination` varchar(100),
	`status` enum('planned','active','completed','cancelled') NOT NULL DEFAULT 'planned',
	`distanceKm` decimal(8,2),
	`fuelCost` decimal(10,2),
	`startedAt` timestamp,
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `trips_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `vehicles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`plateNumber` varchar(20) NOT NULL,
	`model` varchar(100),
	`type` enum('truck','van','pickup','trailer') NOT NULL DEFAULT 'truck',
	`status` enum('active','maintenance','idle','retired') NOT NULL DEFAULT 'active',
	`year` int,
	`mileage` int DEFAULT 0,
	`fuelType` enum('diesel','petrol','electric') NOT NULL DEFAULT 'diesel',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `vehicles_id` PRIMARY KEY(`id`),
	CONSTRAINT `vehicles_plateNumber_unique` UNIQUE(`plateNumber`)
);
