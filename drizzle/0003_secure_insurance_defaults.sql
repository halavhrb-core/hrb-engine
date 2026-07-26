-- Secure future insurance defaults without rewriting existing business decisions.
-- Existing rows are intentionally untouched; activation still requires an explicit approved workflow.
ALTER TABLE `shipments` ALTER COLUMN `insuranceActive` SET DEFAULT false;
--> statement-breakpoint
ALTER TABLE `transport_requests` ALTER COLUMN `isInsured` SET DEFAULT false;
--> statement-breakpoint
ALTER TABLE `transport_requests` ALTER COLUMN `insuranceValue` DROP DEFAULT;
