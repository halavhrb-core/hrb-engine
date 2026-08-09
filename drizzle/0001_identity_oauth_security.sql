CREATE TABLE "identity_audit_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "identity_audit_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenant_id" varchar(64) DEFAULT 'default' NOT NULL,
	"actor_open_id" varchar(256) NOT NULL,
	"action" varchar(96) NOT NULL,
	"outcome" varchar(16) NOT NULL,
	"ip_address" varchar(45),
	"metadata" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_providers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "oauth_providers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tenant_id" varchar(64) DEFAULT 'default' NOT NULL,
	"provider" varchar(32) NOT NULL,
	"client_id" varchar(64) NOT NULL,
	"tenant_azure_id" varchar(64) NOT NULL,
	"redirect_uri" varchar(512) NOT NULL,
	"scopes" text DEFAULT 'openid profile email User.Read' NOT NULL,
	"is_enabled" boolean DEFAULT false NOT NULL,
	"allow_personal_accounts" boolean DEFAULT false NOT NULL,
	"allow_org_accounts" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_providers_tenant_provider_uq" ON "oauth_providers" USING btree ("tenant_id","provider");