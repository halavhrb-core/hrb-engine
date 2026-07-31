ALTER TABLE `shipments` MODIFY COLUMN `insuranceActive` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `transport_requests` MODIFY COLUMN `isInsured` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `transport_requests` MODIFY COLUMN `insuranceValue` double;