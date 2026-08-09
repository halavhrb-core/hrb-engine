CREATE TABLE "accounts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "accounts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenant_id" varchar(64) DEFAULT 'default' NOT NULL,
	"code" varchar(20) NOT NULL,
	"name" varchar(120) NOT NULL,
	"type" varchar(30) NOT NULL,
	"category" varchar(60),
	"parent_id" integer,
	"balance" numeric(15, 2) DEFAULT '0' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "customers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(100) NOT NULL,
	"phone" varchar(20),
	"email" varchar(320),
	"city" varchar(50),
	"type" varchar(32) DEFAULT 'company' NOT NULL,
	"totalorders" integer DEFAULT 0,
	"createdat" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dead_letter_queue" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dead_letter_queue_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenantid" varchar(64) DEFAULT 'default' NOT NULL,
	"messageid" varchar(128) NOT NULL,
	"queue" varchar(128) NOT NULL,
	"payload" jsonb,
	"errormessage" text,
	"errorcode" varchar(64),
	"attemptcount" integer DEFAULT 0 NOT NULL,
	"maxattempts" integer DEFAULT 3 NOT NULL,
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"resolvedby" varchar(64),
	"resolvedat" timestamp,
	"updatedat" timestamp DEFAULT now() NOT NULL,
	"createdat" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "dead_letter_queue_messageid_unique" UNIQUE("messageid")
);
--> statement-breakpoint
CREATE TABLE "drivers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "drivers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenantid" integer DEFAULT 1 NOT NULL,
	"name" varchar(255) NOT NULL,
	"nationalid" varchar(20),
	"phone" varchar(20) NOT NULL,
	"email" varchar(255),
	"licensetype" varchar(50),
	"licensenumber" varchar(50),
	"driverstatus" varchar(32) DEFAULT 'available' NOT NULL,
	"assignedvehicleid" integer,
	"createdat" timestamp DEFAULT now() NOT NULL,
	"updatedat" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "employees_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(100) NOT NULL,
	"phone" varchar(20),
	"role" varchar(32) DEFAULT 'driver' NOT NULL,
	"status" varchar(32) DEFAULT 'active' NOT NULL,
	"salary" numeric(10, 2),
	"vehicleid" integer,
	"createdat" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_categories" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "expense_categories_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenant_id" varchar(64) DEFAULT 'default' NOT NULL,
	"name" varchar(80) NOT NULL,
	"type" varchar(30) NOT NULL,
	"account_code" varchar(20),
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "expenses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenant_id" varchar(64) DEFAULT 'default' NOT NULL,
	"category_id" integer NOT NULL,
	"category_name" varchar(80) NOT NULL,
	"type" varchar(30) NOT NULL,
	"amount" numeric(15, 2) NOT NULL,
	"description" text NOT NULL,
	"date" varchar(12) NOT NULL,
	"reference" varchar(60),
	"vendor" varchar(120),
	"journal_entry_id" integer,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"created_by" varchar(64),
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ilm_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ilm_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenantid" varchar(64) DEFAULT 'default' NOT NULL,
	"eventtype" varchar(128) NOT NULL,
	"entitytype" varchar(64) NOT NULL,
	"entityid" varchar(128) NOT NULL,
	"fromstate" varchar(64),
	"tostate" varchar(64) NOT NULL,
	"triggeredby" varchar(64) NOT NULL,
	"metadata" jsonb,
	"retentiondays" integer DEFAULT 2555 NOT NULL,
	"expiresat" timestamp,
	"createdat" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "invoices_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"invoicenumber" varchar(30) NOT NULL,
	"customerid" integer,
	"shipmentid" integer,
	"amount" numeric(12, 2) NOT NULL,
	"tax" numeric(10, 2) DEFAULT '0',
	"status" varchar(32) DEFAULT 'draft' NOT NULL,
	"duedate" timestamp,
	"paidat" timestamp,
	"createdat" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_invoicenumber_unique" UNIQUE("invoicenumber")
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "journal_entries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenant_id" varchar(64) DEFAULT 'default' NOT NULL,
	"entry_number" varchar(30) NOT NULL,
	"date" varchar(12) NOT NULL,
	"description" text NOT NULL,
	"reference" varchar(60),
	"type" varchar(30) DEFAULT 'manual' NOT NULL,
	"status" varchar(20) DEFAULT 'draft' NOT NULL,
	"total_debit" numeric(15, 2) DEFAULT '0' NOT NULL,
	"total_credit" numeric(15, 2) DEFAULT '0' NOT NULL,
	"created_by" varchar(64),
	"created_at" bigint NOT NULL,
	"posted_at" bigint
);
--> statement-breakpoint
CREATE TABLE "journal_lines" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "journal_lines_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"entry_id" integer NOT NULL,
	"account_id" integer NOT NULL,
	"account_code" varchar(20) NOT NULL,
	"account_name" varchar(120) NOT NULL,
	"debit" numeric(15, 2) DEFAULT '0' NOT NULL,
	"credit" numeric(15, 2) DEFAULT '0' NOT NULL,
	"description" varchar(255),
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sensitive_data_audit" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sensitive_data_audit_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenantid" varchar(64) DEFAULT 'default' NOT NULL,
	"fieldpath" varchar(256) NOT NULL,
	"classification" varchar(32) NOT NULL,
	"accessedby" varchar(64) NOT NULL,
	"accesstype" varchar(32) NOT NULL,
	"ipaddress" varchar(45),
	"purpose" text,
	"encryptionalgo" varchar(32) DEFAULT 'AES-256-GCM',
	"masked" boolean DEFAULT true NOT NULL,
	"createdat" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shipments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"trackingnumber" varchar(30) NOT NULL,
	"customerid" integer,
	"vehicleid" integer,
	"driverid" integer,
	"origin" varchar(100),
	"destination" varchar(100),
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"weight" numeric(8, 2),
	"value" numeric(12, 2),
	"notes" text,
	"createdat" timestamp DEFAULT now() NOT NULL,
	"deliveredat" timestamp,
	CONSTRAINT "shipments_trackingnumber_unique" UNIQUE("trackingnumber")
);
--> statement-breakpoint
CREATE TABLE "spareparts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "spareparts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(100) NOT NULL,
	"partnumber" varchar(30),
	"category" varchar(50),
	"quantity" integer DEFAULT 0,
	"unitprice" numeric(10, 2),
	"minstock" integer DEFAULT 5,
	"createdat" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_contracts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "system_contracts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenantid" varchar(64) DEFAULT 'default' NOT NULL,
	"contractid" varchar(128) NOT NULL,
	"provider" varchar(64) NOT NULL,
	"consumer" varchar(64) NOT NULL,
	"version" varchar(16) DEFAULT '1.0.0' NOT NULL,
	"schemapath" varchar(512),
	"status" varchar(32) DEFAULT 'DRAFT' NOT NULL,
	"lastvalidatedat" timestamp,
	"validationerrors" jsonb,
	"createdat" timestamp DEFAULT now() NOT NULL,
	"updatedat" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "system_contracts_contractid_unique" UNIQUE("contractid")
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "trips_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"vehicleid" integer,
	"driverid" integer,
	"origin" varchar(100),
	"destination" varchar(100),
	"status" varchar(32) DEFAULT 'planned' NOT NULL,
	"distancekm" numeric(8, 2),
	"fuelcost" numeric(10, 2),
	"startedat" timestamp,
	"completedat" timestamp,
	"createdat" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "users_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"openid" varchar(64) NOT NULL,
	"name" text,
	"email" varchar(320),
	"loginmethod" varchar(64),
	"role" varchar(32) DEFAULT 'user' NOT NULL,
	"createdat" timestamp DEFAULT now() NOT NULL,
	"updatedat" timestamp DEFAULT now() NOT NULL,
	"lastsignedin" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_openid_unique" UNIQUE("openid")
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "vehicles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"platenumber" varchar(20) NOT NULL,
	"model" varchar(100),
	"type" varchar(32) DEFAULT 'truck' NOT NULL,
	"status" varchar(32) DEFAULT 'active' NOT NULL,
	"year" integer,
	"mileage" integer DEFAULT 0,
	"fueltype" varchar(32) DEFAULT 'diesel' NOT NULL,
	"createdat" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "vehicles_platenumber_unique" UNIQUE("platenumber")
);
