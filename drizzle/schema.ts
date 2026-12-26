import { pgTable, index, uniqueIndex, integer, varchar, numeric, boolean, bigint, unique, jsonb, text, timestamp, foreignKey, date, check, bigserial, char, primaryKey, uuid, smallint } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ── Users (auth) ──
export const users = pgTable("users", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  openId: varchar("openid", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginmethod", { length: 64 }),
  role: varchar("role", { length: 32, enum: ["user", "admin"] }).default("user").notNull(),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  updatedAt: timestamp("updatedat").defaultNow().notNull(),
  lastSignedIn: timestamp("lastsignedin").defaultNow().notNull(),
  // The deployed table carries tenant_id (varchar(64), NOT NULL, default
  // 'default', indexed by users_tenant_id_idx) but this definition omitted it.
  // The User type therefore had no tenantId, so every tenant check reading it
  // failed to compile while the column sat populated in the database.
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
  // Added by drizzle/0011_sessions_and_user_status.sql. verifyAccessToken and
  // createSession both require status = 'active', so account suspension takes
  // effect on the next request rather than waiting for token expiry.
  status: varchar("status", {
    length: 32,
    enum: ["active", "suspended", "disabled", "pending"],
  }).default("active").notNull(),
// Matched by server/auth/router.ts to resolve a returning federated user. The
// provider-side subject identifier is used rather than the email address,
// because an address can be reassigned within a directory while the subject
// identifier is stable. Absent these two columns a Microsoft sign-in had
// nothing to match on — one of the two independent reasons that flow never
// completed.
oauthProvider: varchar("oauth_provider", { length: 32 }),
oauthProviderId: varchar("oauth_provider_id", { length: 255 }),
});
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ── Session store (drizzle/0011_sessions_and_user_status.sql) ──
// Backs server/auth/sessions.ts. Refresh tokens are stored only as SHA-256
// digests; reuse of a revoked token invalidates every session for that user.
export const sessions = pgTable("sessions", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  userId: integer("user_id").notNull(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
  refreshToken: varchar("refresh_token", { length: 128 }).notNull(),
  refreshTokenHash: varchar("refresh_token_hash", { length: 128 }).notNull().unique(),
  deviceInfo: varchar("device_info", { length: 512 }),
  ipAddress: varchar("ip_address", { length: 45 }),
  expiresAt: timestamp("expires_at").notNull(),
  revoked: boolean("revoked").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type Session = typeof sessions.$inferSelect;
export type InsertSession = typeof sessions.$inferInsert;

// ── Tenant-scoped identity provider settings (secrets remain in runtime env) ──
export const oauthProviders = pgTable("oauth_providers", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull().default("default"),
  provider: varchar("provider", { length: 32 }).notNull(),
  clientId: varchar("client_id", { length: 64 }).notNull(),
  tenantAzureId: varchar("tenant_azure_id", { length: 64 }).notNull(),
  redirectUri: varchar("redirect_uri", { length: 512 }).notNull(),
  scopes: text("scopes").notNull().default("openid profile email User.Read"),
  isEnabled: boolean("is_enabled").notNull().default(false),
  allowPersonalAccounts: boolean("allow_personal_accounts").notNull().default(false),
  allowOrgAccounts: boolean("allow_org_accounts").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => [
  uniqueIndex("oauth_providers_tenant_provider_uq").on(table.tenantId, table.provider),
]);
export type OAuthProvider = typeof oauthProviders.$inferSelect;
export type InsertOAuthProvider = typeof oauthProviders.$inferInsert;

// ── Immutable identity configuration and login audit evidence ──
export const identityAuditEvents = pgTable("identity_audit_events", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull().default("default"),
  actorOpenId: varchar("actor_open_id", { length: 256 }).notNull(),
  action: varchar("action", { length: 96 }).notNull(),
  outcome: varchar("outcome", { length: 16, enum: ["success", "failure"] }).notNull(),
  ipAddress: varchar("ip_address", { length: 45 }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type IdentityAuditEvent = typeof identityAuditEvents.$inferSelect;


// ── Vehicles ──
export const vehicles = pgTable("vehicles", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  plateNumber: varchar("platenumber", { length: 20 }).notNull().unique(),
  model: varchar("model", { length: 100 }),
  type: varchar("type", { length: 32, enum: ["truck", "van", "pickup", "trailer"] }).default("truck").notNull(),
  // inactive/idle and decommissioned/retired are the same states named by two
  // generations. Both spellings are accepted so neither existing rows nor
  // existing code break; idle and retired are preferred for new writes.
  status: varchar("status", {
    length: 32,
    enum: [
      "active",
      "maintenance",
      "idle",
      "retired",
      "inactive",
      "decommissioned",
    ],
  }).default("active").notNull(),
  year: integer("year"),
  mileage: integer("mileage").default(0),
  fuelType: varchar("fueltype", { length: 32, enum: ["diesel", "petrol", "electric"] }).default("diesel").notNull(),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  assignedDriverId: integer("assigned_driver_id"),
  // See the note on tenantId in the users table above: the column is deployed,
  // it was only missing from this definition.

  // Both collected by the add-vehicle form and discarded for want of a column
  // until 0018.
  make: varchar("make", { length: 64 }),
  color: varchar("color", { length: 32 }),

  // Columns the matching engine reads. See 0019.
  currentLat: numeric("current_lat", { precision: 10, scale: 7 }),
  currentLng: numeric("current_lng", { precision: 10, scale: 7 }),
  // The engine's mapVehicleTypeToBodyCode reads free-text vehicle types
  // (refrigerated, lowbed, tipper...), wider than the truck/van/pickup/trailer
  // enum on `type`, so it is a separate column rather than a widened enum.
  vehicleType: varchar("vehicle_type", { length: 64 }),
  vin: varchar("vin", { length: 32 }),
  maxPayloadKg: integer("max_payload_kg"),
  // Marketplace exposure, private by default. The reserved matching router pinned
  // every asset to Visibility.PUBLIC regardless of the owner's wishes, which would
  // publish a competitor's fleet without consent. Defaulting to private means a
  // fleet is never exposed by omission.
  marketplaceVisibility: varchar("marketplace_visibility", {
    length: 16,
    enum: ["private", "network", "public"],
  }).default("private").notNull(),
 tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
});
export type Vehicle = typeof vehicles.$inferSelect;

// ── Employees / Drivers ──
export const employees = pgTable("employees", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  role: varchar("role", { length: 32, enum: ["driver", "warehouse", "admin", "accountant"] }).default("driver").notNull(),
  status: varchar("status", { length: 32, enum: ["active", "leave", "terminated"] }).default("active").notNull(),
  salary: numeric("salary", { precision: 10, scale: 2 }),
  vehicleId: integer("vehicleid"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
});
export type Employee = typeof employees.$inferSelect;

// ── Customers ──
export const customers = pgTable("customers", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 320 }),
  city: varchar("city", { length: 100 }),
  type: varchar("type", { length: 32, enum: ["individual", "company"] }).default("company").notNull(),
  totalOrders: integer("totalorders").default(0),
  // drizzle/0013_customer_status.sql. Required by customers.shipmentOptions,
  // which lists the customers a new consignment may be raised against: a
  // customer suspended for non-payment, held under an open claim dispute, or
  // blocked pending compliance review must not appear as a valid choice.
  // See release-evidence/CUSTOMER_STATUS_DECISION.md.
  status: varchar("status", {
    length: 16,
    enum: ["active", "suspended", "blocked", "inactive"],
  }).default("active").notNull(),
  createdAt: timestamp("createdat").defaultNow().notNull(),

  // Buyer commercial registration, required on B2B invoices under Saudi
  // e-invoicing rules. Unique per tenant rather than globally: two organisations
  // may legitimately share a customer. See 0018.
  commercialRegNo: varchar("commercial_reg_no", { length: 20 }),
  vatNumber: varchar("vat_number", { length: 20 }),
  contactName: varchar("contact_name", { length: 255 }),
  address: text("address"),
  creditLimit: numeric("credit_limit", { precision: 14, scale: 2 }).default("0").notNull(),
  paymentTermsDays: integer("payment_terms_days").default(0).notNull(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
}, table => [
  uniqueIndex("customers_tenant_id_id_uq").on(table.tenantId, table.id),
]);
export type Customer = typeof customers.$inferSelect;

// Explicit account-to-customer relation for the external beneficiary portal.
// Customer data is never inferred from a request parameter or an email match.
export const externalCustomerAccess = pgTable("external_customer_access", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  customerId: integer("customer_id").notNull(),
  userId: integer("user_id").notNull(),
  accessState: varchar("access_state", { length: 16 }).notNull().default("ACTIVE"),
  grantedBy: integer("granted_by").notNull(),
  grantedAt: bigint("granted_at", { mode: "number" }).notNull().$defaultFn(() => Date.now()),
  revokedBy: integer("revoked_by"),
  revokedAt: bigint("revoked_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull().$defaultFn(() => Date.now()),
}, table => [
  uniqueIndex("external_customer_access_unique_assignment").on(table.tenantId, table.customerId, table.userId),
  index("external_customer_access_active_user_idx").on(table.tenantId, table.userId, table.customerId),
]);

// ── Shipments ──
export const shipments = pgTable("shipments", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  trackingNumber: varchar("trackingnumber", { length: 30 }).notNull().unique(),
  customerId: integer("customerid"),
  vehicleId: integer("vehicleid"),
  driverId: integer("driverid"),
  // Legacy city labels remain populated for backward-compatible screens.
  origin: varchar("origin", { length: 100 }),
  destination: varchar("destination", { length: 100 }),
  originCity: varchar("origin_city", { length: 100 }),
  originAddress: text("origin_address"),
  originLat: numeric("origin_lat", { precision: 9, scale: 6 }),
  originLng: numeric("origin_lng", { precision: 9, scale: 6 }),
  destinationCity: varchar("destination_city", { length: 100 }),
  destinationAddress: text("destination_address"),
  destinationLat: numeric("destination_lat", { precision: 9, scale: 6 }),
  destinationLng: numeric("destination_lng", { precision: 9, scale: 6 }),
  // The approval stages come from server/routers/shipments.ts, which modelled a
  // real custody workflow (draft -> pending_approval -> approved -> assigned)
  // while this enum stopped at pending -> in_transit. Approval before assignment
  // is the point at which legal responsibility for the cargo transfers, and that
  // transfer is what the carrier's-liability cover is triggered against, so the
  // stages are preserved rather than collapsed. The original values are kept so
  // existing rows stay valid. The deployed table carries no check constraint on
  // this column, so widening the enum needs no migration.
  // See release-evidence/STATUS_VOCABULARY_CONFLICT.md.
  status: varchar("status", {
    length: 32,
    enum: [
      "pending",
      "draft",
      "pending_approval",
      "approved",
      "assigned",
      "in_transit",
      "delivered",
      // The closing stages of the custody cycle, from the ALLOWED_TRANSITIONS
      // machine in server/routers/shipments.ts. pod_confirmed is the distinction
      // between claiming delivery and proving it: no invoice may be raised on an
      // unproven delivery, and no consignment closes before it is invoiced. An
      // insurer asks when custody transferred and when it ended, and this
      // sequence is the answer.
      "pod_confirmed",
      "invoiced",
      "closed",
      "cancelled",
      "returned",
    ],
  }).default("pending").notNull(),
  weight: numeric("weight", { precision: 8, scale: 2 }),
  value: numeric("value", { precision: 12, scale: 2 }),
  notes: text("notes"),
  // drizzle/0014_shipment_insurance_link.sql. shipments.ts already wrote these
  // two fields on creation, against columns that did not exist, so the on-demand
  // cover mechanism could never activate. They are the link between the insurance
  // tables and the consignment, which is where cover is actually bought.
  insuranceActive: boolean("insurance_active").default(false).notNull(),
  insurancePolicyRef: varchar("insurance_policy_ref", { length: 100 }),
  // When cover took effect — distinct from createdAt, because a consignment may
  // be raised before cover is activated and a claim turns on when cover began.
  insuranceActivatedAt: timestamp("insurance_activated_at"),
  // Declared cargo value at the moment of cover, so a later edit to `value`
  // cannot retroactively change what was insured.
  insuredValue: numeric("insured_value", { precision: 14, scale: 2 }),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  deliveredAt: timestamp("deliveredat"),

  // Cargo class. Carrier liability cover is priced and excluded by cargo class,
  // so a claim on a shipment of unknown class cannot be assessed. See 0018.
  cargoType: varchar("cargo_type", { length: 64 }),
  cargoDescription: text("cargo_description"),
  piecesCount: integer("pieces_count"),
  price: numeric("price", { precision: 12, scale: 2 }),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
}, table => [
  foreignKey({
    columns: [table.tenantId, table.customerId],
    foreignColumns: [customers.tenantId, customers.id],
    name: "shipments_tenant_customer_fk",
  }).onDelete("restrict"),
]);
export type Shipment = typeof shipments.$inferSelect;

// ── Trips ──
export const trips = pgTable("trips", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  vehicleId: integer("vehicleid"),
  driverId: integer("driverid"),
  origin: varchar("origin", { length: 100 }),
  destination: varchar("destination", { length: 100 }),
  // active and in_progress are the same state named by the two generations; the
  // trips router models the transition machine on in_progress. Both are accepted
  // so neither the router nor any existing row breaks, and in_progress is
  // preferred for new writes. The deployed table has no check constraint on this
  // column and currently holds no rows, so nothing needs rewriting.
  // See release-evidence/STATUS_VOCABULARY_CONFLICT.md.
  status: varchar("status", {
    length: 32,
    enum: ["planned", "in_progress", "active", "completed", "cancelled"],
  }).default("planned").notNull(),
  distanceKm: numeric("distancekm", { precision: 8, scale: 2 }),
  fuelCost: numeric("fuelcost", { precision: 10, scale: 2 }),
  startedAt: timestamp("startedat"),
  completedAt: timestamp("completedat"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
});
export type Trip = typeof trips.$inferSelect;

// ── Invoices ──
export const invoices = pgTable("invoices", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  invoiceNumber: varchar("invoicenumber", { length: 30 }).notNull().unique(),
  customerId: integer("customerid"),
  shipmentId: integer("shipmentid"),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  tax: numeric("tax", { precision: 10, scale: 2 }).default("0"),
  status: varchar("status", { length: 32, enum: ["draft", "sent", "paid", "overdue", "cancelled"] }).default("draft").notNull(),
  dueDate: timestamp("duedate"),
  paidAt: timestamp("paidat"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
});
export type Invoice = typeof invoices.$inferSelect;

// ── Spare Parts ──
// [SUPERSEDED] spareParts moved to spare_parts table below with full schema

// ── Dead Letter Queue — BND-36 ──
export const deadLetterQueue = pgTable("dead_letter_queue", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenantid", { length: 64 }).notNull().default("default"),
  messageId: varchar("messageid", { length: 128 }).notNull().unique(),
  queue: varchar("queue", { length: 128 }).notNull(),
  payload: jsonb("payload"),
  errorMessage: text("errormessage"),
  errorCode: varchar("errorcode", { length: 64 }),
  attemptCount: integer("attemptcount").default(0).notNull(),
  maxAttempts: integer("maxattempts").default(3).notNull(),
  status: varchar("status", { length: 32, enum: ["pending", "retrying", "resolved", "abandoned"] }).default("pending").notNull(),
  resolvedBy: varchar("resolvedby", { length: 64 }),
  resolvedAt: timestamp("resolvedat"),
  updatedAt: timestamp("updatedat").defaultNow().notNull(),
  createdAt: timestamp("createdat").defaultNow().notNull(),
});
export type DeadLetterMessage = typeof deadLetterQueue.$inferSelect;
export type InsertDeadLetterMessage = typeof deadLetterQueue.$inferInsert;

// ── ILM Events — BND-37 ──
export const ilmEvents = pgTable("ilm_events", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenantid", { length: 64 }).notNull().default("default"),
  eventType: varchar("eventtype", { length: 128 }).notNull(),
  entityType: varchar("entitytype", { length: 64 }).notNull(),
  entityId: varchar("entityid", { length: 128 }).notNull(),
  fromState: varchar("fromstate", { length: 64 }),
  toState: varchar("tostate", { length: 64 }).notNull(),
  triggeredBy: varchar("triggeredby", { length: 64 }).notNull(),
  metadata: jsonb("metadata"),
  retentionDays: integer("retentiondays").default(2555).notNull(),
  expiresAt: timestamp("expiresat"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
});
export type IlmEvent = typeof ilmEvents.$inferSelect;
export type InsertIlmEvent = typeof ilmEvents.$inferInsert;

// ── Sensitive Data Audit — BND-35 ──
export const sensitiveDataAudit = pgTable("sensitive_data_audit", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenantid", { length: 64 }).notNull().default("default"),
  fieldPath: varchar("fieldpath", { length: 256 }).notNull(),
  classification: varchar("classification", { length: 32, enum: ["PII", "FINANCIAL", "HEALTH", "LEGAL", "CONFIDENTIAL"] }).notNull(),
  accessedBy: varchar("accessedby", { length: 64 }).notNull(),
  accessType: varchar("accesstype", { length: 32, enum: ["READ", "WRITE", "DELETE", "EXPORT"] }).notNull(),
  ipAddress: varchar("ipaddress", { length: 45 }),
  purpose: text("purpose"),
  encryptionAlgo: varchar("encryptionalgo", { length: 32 }).default("AES-256-GCM"),
  masked: boolean("masked").default(true).notNull(),
  createdAt: timestamp("createdat").defaultNow().notNull(),
});
export type SensitiveDataAuditRecord = typeof sensitiveDataAudit.$inferSelect;
export type InsertSensitiveDataAuditRecord = typeof sensitiveDataAudit.$inferInsert;

// ── System Contracts — BND-32 ──
export const systemContracts = pgTable("system_contracts", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenantid", { length: 64 }).notNull().default("default"),
  contractId: varchar("contractid", { length: 128 }).notNull(),
  provider: varchar("provider", { length: 64 }).notNull(),
  consumer: varchar("consumer", { length: 64 }).notNull(),
  version: varchar("version", { length: 16 }).notNull().default("1.0.0"),
  schemaPath: varchar("schemapath", { length: 512 }),
  status: varchar("status", { length: 32, enum: ["ACTIVE", "DEPRECATED", "DRAFT", "BROKEN"] }).default("DRAFT").notNull(),
  lastValidatedAt: timestamp("lastvalidatedat"),
  validationErrors: jsonb("validationerrors"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  updatedAt: timestamp("updatedat").defaultNow().notNull(),
}, table => [
  uniqueIndex("system_contracts_tenant_contract_uq").on(table.tenantId, table.contractId),
]);
export type SystemContract = typeof systemContracts.$inferSelect;
export type InsertSystemContract = typeof systemContracts.$inferInsert;

// ── Drivers ──
// ── Accounting: Chart of Accounts ──
export const accounts = pgTable('accounts', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull().default('default'),
  code: varchar('code', { length: 20 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  type: varchar('type', { length: 30 }).notNull(), // asset|liability|equity|revenue|expense
  category: varchar('category', { length: 60 }), // مصروفات مخزون|مصاريف إدارية|إيرادات|...
  parentId: integer('parent_id'),
  balance: numeric('balance', { precision: 15, scale: 2 }).notNull().default('0'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── Accounting: Journal Entries ──
export const journalEntries = pgTable('journal_entries', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull().default('default'),
  entryNumber: varchar('entry_number', { length: 30 }).notNull(),
  date: varchar('date', { length: 12 }).notNull(), // YYYY-MM-DD
  description: text('description').notNull(),
  reference: varchar('reference', { length: 60 }),
  type: varchar('type', { length: 30 }).notNull().default('manual'), // manual|auto|expense|inventory
  status: varchar('status', { length: 20 }).notNull().default('draft'), // draft|posted|reversed
  totalDebit: numeric('total_debit', { precision: 15, scale: 2 }).notNull().default('0'),
  totalCredit: numeric('total_credit', { precision: 15, scale: 2 }).notNull().default('0'),
  createdBy: varchar('created_by', { length: 64 }),
  // Segregation of duties, read by auditReadiness gate 1. varchar to match created_by,
  // which holds an email or openId rather than a numeric id (see accounting.ts). A numeric
  // approver could never be compared against a textual creator, so the gate would pass
  // silently. Enforced in the database by journal_entries_creator_not_approver and
  // journal_entries_posted_requires_approval — see 0021.
  approvedBy: varchar('approved_by', { length: 255 }),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  postedAt: bigint('posted_at', { mode: 'number' }),
});

// ── Accounting: Journal Lines (double-entry) ──
export const journalLines = pgTable('journal_lines', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  entryId: integer('entry_id').notNull(),
  accountId: integer('account_id').notNull(),
  accountCode: varchar('account_code', { length: 20 }).notNull(),
  accountName: varchar('account_name', { length: 120 }).notNull(),
  debit: numeric('debit', { precision: 15, scale: 2 }).notNull().default('0'),
  credit: numeric('credit', { precision: 15, scale: 2 }).notNull().default('0'),
  description: varchar('description', { length: 255 }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── Accounting: Expense Categories ──
export const expenseCategories = pgTable('expense_categories', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull().default('default'),
  name: varchar('name', { length: 80 }).notNull(),
  type: varchar('type', { length: 30 }).notNull(), // inventory|admin|operational|other
  accountCode: varchar('account_code', { length: 20 }),
  isActive: boolean('is_active').notNull().default(true),
});

// ── Accounting: Expenses ──
export const expenses = pgTable('expenses', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull().default('default'),
  categoryId: integer('category_id').notNull(),
  categoryName: varchar('category_name', { length: 80 }).notNull(),
  type: varchar('type', { length: 30 }).notNull(), // inventory|admin|operational
  amount: numeric('amount', { precision: 15, scale: 2 }).notNull(),
  description: text('description').notNull(),
  date: varchar('date', { length: 12 }).notNull(),
  reference: varchar('reference', { length: 60 }),
  vendor: varchar('vendor', { length: 120 }),
  journalEntryId: integer('journal_entry_id'),
  status: varchar('status', { length: 20 }).notNull().default('pending'), // pending|approved|rejected
  createdBy: varchar('created_by', { length: 64 }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

export const drivers = pgTable('drivers', {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  // The deployed table carries two tenant columns: tenantid (integer, from the
  // unapplied MySQL generation) and tenant_id (varchar(64), matching every other
  // scoped table). tenant_id is canonical, so tenantId maps to it and the legacy
  // integer column is exposed separately as legacyTenantId rather than deleted,
  // since it may hold rows. See release-evidence/TENANT_COLUMNS_CONFIRMED.md.
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
  legacyTenantId: integer("tenantid").default(1),
  name: varchar("name", { length: 255 }).notNull(),
  nationalId: varchar("nationalid", { length: 20 }),
  phone: varchar("phone", { length: 20 }).notNull(),
  email: varchar("email", { length: 255 }),
  licenseType: varchar("licensetype", { length: 50 }),
  licenseNumber: varchar("licensenumber", { length: 50 }),
  status: varchar("driverstatus", { length: 32, enum: ["available", "on_trip", "off_duty", "suspended"] }).default("available").notNull(),
  assignedVehicleId: integer("assignedvehicleid"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  updatedAt: timestamp("updatedat").defaultNow().notNull(),
});
export type Driver = typeof drivers.$inferSelect;
export type InsertDriver = typeof drivers.$inferInsert;


// ══════════════════════════════════════════════════════════════════════════════
// قوالب العميل التجريبي — قطع الغيار والسوبرماركت
// ══════════════════════════════════════════════════════════════════════════════

// ── قطع الغيار (Spare Parts) ──────────────────────────────────────────────
export const spareParts = pgTable('spare_parts', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  sku: varchar('sku', { length: 50 }).notNull(),
  barcode: varchar('barcode', { length: 50 }),
  originalPartNumber: varchar('original_part_number', { length: 100 }),
  alternatePartNumber: varchar('alternate_part_number', { length: 100 }),
  name: varchar('name', { length: 255 }).notNull(),
  nameEn: varchar('name_en', { length: 255 }),
  brand: varchar('brand', { length: 100 }),
  category: varchar('category', { length: 100 }),
  // التوافق
  compatibleMake: varchar('compatible_make', { length: 100 }),
  compatibleModel: varchar('compatible_model', { length: 100 }),
  compatibleYearFrom: integer('compatible_year_from'),
  compatibleYearTo: integer('compatible_year_to'),
  compatibleEngine: varchar('compatible_engine', { length: 100 }),
  // التسعير
  costPrice: numeric('cost_price', { precision: 12, scale: 2 }).notNull().default('0'),
  sellPrice: numeric('sell_price', { precision: 12, scale: 2 }).notNull().default('0'),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).default('15'),
  // المخزون
  warehouseId: integer('warehouse_id'),
  branchId: integer('branch_id'),
  quantity: integer('quantity').notNull().default(0),
  minQuantity: integer('min_quantity').default(0),
  reorderPoint: integer('reorder_point').default(0),
  // التتبع
  serialNumber: varchar('serial_number', { length: 100 }),
  batchNumber: varchar('batch_number', { length: 100 }),
  warrantyMonths: integer('warranty_months').default(0),
  supplierId: integer('supplier_id'),
  // الحالة
  isActive: boolean('is_active').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── حركات قطع الغيار ──────────────────────────────────────────────────────
export const sparePartMovements = pgTable('spare_part_movements', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  partId: integer('part_id').notNull(),
  movementType: varchar('movement_type', { length: 30 }).notNull(), // purchase, sale, return_purchase, return_sale, damage, adjustment, transfer
  quantity: integer('quantity').notNull(),
  quantityBefore: integer('quantity_before').notNull(),
  quantityAfter: integer('quantity_after').notNull(),
  unitCost: numeric('unit_cost', { precision: 12, scale: 2 }),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }),
  referenceNumber: varchar('reference_number', { length: 50 }),
  journalEntryId: integer('journal_entry_id'), // ربط بشجرة الحسابات
  notes: text('notes'),
  createdBy: integer('created_by'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── السوبرماركت (Grocery Items) ──────────────────────────────────────────
export const groceryItems = pgTable('grocery_items', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  barcode: varchar('barcode', { length: 50 }).notNull(),
  plu: varchar('plu', { length: 20 }),
  name: varchar('name', { length: 255 }).notNull(),
  nameEn: varchar('name_en', { length: 255 }),
  category: varchar('category', { length: 100 }),
  unit: varchar('unit', { length: 20 }).notNull().default('piece'), // piece, kg, liter, box
  weight: numeric('weight', { precision: 10, scale: 3 }),
  // التسعير
  costPrice: numeric('cost_price', { precision: 12, scale: 2 }).notNull().default('0'),
  sellPrice: numeric('sell_price', { precision: 12, scale: 2 }).notNull().default('0'),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).default('15'),
  // المخزون والصلاحية
  quantity: integer('quantity').notNull().default(0),
  minQuantity: integer('min_quantity').default(0),
  batchNumber: varchar('batch_number', { length: 100 }),
  expiryDate: varchar('expiry_date', { length: 10 }), // YYYY-MM-DD
  expiryAlertDays: integer('expiry_alert_days').default(30),
  // الفرع والمخزن
  warehouseId: integer('warehouse_id'),
  branchId: integer('branch_id'),
  supplierId: integer('supplier_id'),
  // الحالة
  isActive: boolean('is_active').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── حركات السوبرماركت ──────────────────────────────────────────────────────
export const groceryMovements = pgTable('grocery_movements', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  itemId: integer('item_id').notNull(),
  movementType: varchar('movement_type', { length: 30 }).notNull(), // purchase, sale, return, waste, adjustment, transfer
  quantity: integer('quantity').notNull(),
  unitCost: numeric('unit_cost', { precision: 12, scale: 2 }),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }),
  discount: numeric('discount', { precision: 12, scale: 2 }).default('0'),
  referenceNumber: varchar('reference_number', { length: 50 }),
  journalEntryId: integer('journal_entry_id'),
  notes: text('notes'),
  createdBy: integer('created_by'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── الموردون ──────────────────────────────────────────────────────────────
export const suppliers = pgTable('suppliers', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  phone: varchar('phone', { length: 20 }),
  email: varchar('email', { length: 255 }),
  address: text('address'),
  taxNumber: varchar('tax_number', { length: 30 }),
  commercialReg: varchar('commercial_reg', { length: 30 }),
  paymentTerms: varchar('payment_terms', { length: 50 }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── الفروع ──────────────────────────────────────────────────────────────────
export const branches = pgTable('branches', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  address: text('address'),
  phone: varchar('phone', { length: 20 }),
  managerId: integer('manager_id'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── تسجيلات صوتية ──────────────────────────────────────────────────────────
export const voiceRecordings = pgTable('voice_recordings', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  userId: integer('user_id').notNull(),
  sessionId: varchar('session_id', { length: 64 }).notNull(),
  storageKey: varchar('storage_key', { length: 255 }).notNull(),
  storageUrl: varchar('storage_url', { length: 500 }),
  durationMs: integer('duration_ms'),
  mimeType: varchar('mime_type', { length: 50 }).default('audio/webm'),
  fileSizeBytes: integer('file_size_bytes'),
  transcript: text('transcript'),
  transcriptLang: varchar('transcript_lang', { length: 10 }),
  status: varchar('status', { length: 30 }).notNull().default('pending'), // pending, uploading, transcribing, completed, failed
  correlationId: varchar('correlation_id', { length: 20 }),
  errorDetail: text('error_detail'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── جلسات المحادثة ──────────────────────────────────────────────────────────
export const chatSessions = pgTable('chat_sessions', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  userId: integer('user_id').notNull(),
  sessionId: varchar('session_id', { length: 64 }).notNull(),
  sector: varchar('sector', { length: 50 }),
  role: varchar('role', { length: 20 }).notNull(), // user | assistant | system
  content: text('content').notNull(),
  provider: varchar('provider', { length: 30 }),
  model: varchar('model', { length: 50 }),
  tokensUsed: integer('tokens_used'),
  correlationId: varchar('correlation_id', { length: 20 }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── TASK 7: Source Ingestion & Version Store ────────────────────────────────
export const sourceRegistry = pgTable('source_registry', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  sourceId: varchar('source_id', { length: 128 }).notNull(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  ownerId: integer('owner_id').notNull(),
  classification: varchar('classification', { length: 50 }).notNull(), // CANONICAL_RUNTIME_EVIDENCE, CANONICAL_REPOSITORY_SOURCE, OWNER_APPROVED_SOURCE, TENANT_APPROVED_SOURCE
  purpose: text('purpose').notNull(),
  tags: text('tags').notNull(), // JSON array stored as text
  currentVersion: integer('current_version').default(0),
  status: varchar('status', { length: 30 }).notNull().default('PENDING'), // PENDING, QUARANTINED, REJECTED, VERIFIED, EXPIRED, REVOKED, SUPERSEDED, REVIEW_REQUIRED
  storagePath: varchar('storage_path', { length: 500 }), // tenant-prefixed HRB storage
  mimeType: varchar('mime_type', { length: 100 }),
  fileSizeBytes: integer('file_size_bytes'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  verifiedAt: bigint('verified_at', { mode: 'number' }),
  revokedAt: bigint('revoked_at', { mode: 'number' }),
  expiresAt: bigint('expires_at', { mode: 'number' }),
}, table => [
  uniqueIndex('source_registry_tenant_source_uq').on(table.tenantId, table.sourceId),
]);

export const sourceVersions = pgTable('source_versions', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  sourceId: varchar('source_id', { length: 128 }).notNull(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  version: integer('version').notNull(),
  sha256: varchar('sha256', { length: 64 }).notNull(),
  storagePath: varchar('storage_path', { length: 500 }).notNull(),
  fileSizeBytes: integer('file_size_bytes'),
  status: varchar('status', { length: 30 }).notNull().default('PENDING'),
  changeDescription: text('change_description'),
  createdBy: integer('created_by').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  verifiedAt: bigint('verified_at', { mode: 'number' }),
  verifiedBy: integer('verified_by'),
  rejectedAt: bigint('rejected_at', { mode: 'number' }),
  rejectionReason: text('rejection_reason'),
  supersededAt: bigint('superseded_at', { mode: 'number' }),
  supersededBy: integer('superseded_by_version'),
});

export const sourceGateResults = pgTable('source_gate_results', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  sourceId: varchar('source_id', { length: 128 }).notNull(),
  version: integer('version').notNull(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  gateId: varchar('gate_id', { length: 30 }).notNull(), // G1_INGESTION, G2_FRESHNESS, G3_AUTHORITY, G4_CONSISTENCY, G5_PURPOSE_FIT
  status: varchar('status', { length: 10 }).notNull(), // PASS, FAIL
  detail: text('detail'),
  evaluatedAt: bigint('evaluated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  evaluatedBy: varchar('evaluated_by', { length: 50 }).notNull(), // system, owner_id
});

export const sourceAuditLog = pgTable('source_audit_log', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  sourceId: varchar('source_id', { length: 128 }).notNull(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  action: varchar('action', { length: 30 }).notNull(), // CREATED, UPLOADED, VERIFIED, REJECTED, REVOKED, EXPIRED, SUPERSEDED, QUARANTINED, REFRESHED
  version: integer('version'),
  performedBy: integer('performed_by').notNull(),
  detail: text('detail'),
  correlationId: varchar('correlation_id', { length: 20 }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});


// ════════════════════════════════════════════════════════════════════════════
// Tables recovered from the deployed database
//
// Everything below was generated by `drizzle-kit pull` against the live
// PostgreSQL 16.14 instance (75 tables, 870 columns, 78 indexes, 26 foreign
// keys, 65 check constraints) and appended here unchanged.
//
// Why this was necessary: this file defined 31 tables while the database held
// 75. Forty-four deployed tables — the accounting ledger, the spare-parts
// catalogue, the grocery and POS tables, inventory movements, warehouses,
// tenant membership, the audit trail, consent events, HR and projects — were
// invisible to the type layer, so every router that needed them failed to
// compile. The capabilities were already built and migrated; only the
// definitions were missing.
//
// These definitions are derived from the deployed schema rather than written by
// hand, so they cannot drift from it. Regenerate with:
//
//   DATABASE_URL=... npx drizzle-kit pull
//
// Note on duplicates: the database contains both `spare_parts` (30 columns,
// tenant_id present) and `spareparts` (8 columns, no tenant_id), the second
// being a relic of the unapplied MySQL generation. Both are defined here so the
// type layer matches reality; `spareParts` is the tenant-isolated one and the
// only one application code may read. See
// release-evidence/SECTOR_QUERY_TARGET_DEFECT.md.
// ════════════════════════════════════════════════════════════════════════════

export const spareparts = pgTable("spareparts", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "spareparts_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	name: varchar({ length: 100 }).notNull(),
	partnumber: varchar({ length: 30 }),
	category: varchar({ length: 50 }),
	quantity: integer().default(0),
	unitprice: numeric({ precision: 10, scale:  2 }),
	minstock: integer().default(5),
	createdat: timestamp({ mode: 'string' }).defaultNow().notNull(),
});

export const auditTrail = pgTable("audit_trail", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "audit_trail_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	actorId: varchar("actor_id", { length: 256 }),
	action: varchar({ length: 128 }).notNull(),
	entityType: varchar("entity_type", { length: 64 }),
	entityId: varchar("entity_id", { length: 128 }),
	oldValue: jsonb("old_value"),
	newValue: jsonb("new_value"),
	ipAddress: varchar("ip_address", { length: 45 }),
	correlationId: varchar("correlation_id", { length: 64 }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	// Each record's hash covers its predecessor's, so no past event can be altered
	// or removed without detectably breaking the chain. Added in migration 0017.
	hashChain: varchar("hash_chain", { length: 128 }),
}, (table) => [
	index("audit_trail_tenant_created_idx").using("btree", table.tenantId.asc().nullsLast().op("timestamp_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	index("idx_audit_trail_tenant").using("btree", table.tenantId.asc().nullsLast().op("timestamp_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
]);

export const warehouses = pgTable("warehouses", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "warehouses_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	name: varchar({ length: 128 }).notNull(),
	location: varchar({ length: 256 }),
	manager: varchar({ length: 128 }),
	isActive: boolean("is_active").default(true).notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	code: varchar({ length: 64 }),
	address: text(),
	capacity: numeric({ precision: 14, scale:  3 }),
	branchId: integer("branch_id"),
}, (table) => [
	index("warehouses_tenant_active_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.isActive.asc().nullsLast().op("text_ops")),
	uniqueIndex("warehouses_tenant_code_uq").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.code.asc().nullsLast().op("text_ops")).where(sql`(code IS NOT NULL)`),
	uniqueIndex("warehouses_tenant_id_id_uq").on(table.tenantId, table.id),
]);

export const leaveRequests = pgTable("leave_requests", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "leave_requests_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	employeeId: integer("employee_id"),
	leaveType: varchar("leave_type", { length: 32 }).default('annual').notNull(),
	startDate: date("start_date").notNull(),
	endDate: date("end_date").notNull(),
	days: integer().default(1).notNull(),
	reason: text(),
	status: varchar({ length: 16 }).default('pending').notNull(),
	approvedBy: varchar("approved_by", { length: 256 }),
	approvedAt: timestamp("approved_at", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_leave_requests_employee").using("btree", table.employeeId.asc().nullsLast().op("int4_ops")),
	foreignKey({
			columns: [table.employeeId],
			foreignColumns: [employees.id],
			name: "leave_requests_employee_id_fkey"
		}).onDelete("cascade"),
]);

export const inventoryItems = pgTable("inventory_items", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "inventory_items_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	warehouseId: integer("warehouse_id"),
	sku: varchar({ length: 64 }),
	name: varchar({ length: 256 }).notNull(),
	category: varchar({ length: 64 }),
	unit: varchar({ length: 32 }).default('piece').notNull(),
	quantity: numeric({ precision: 12, scale:  3 }).default('0').notNull(),
	minQuantity: numeric("min_quantity", { precision: 12, scale:  3 }).default('0').notNull(),
	unitCost: numeric("unit_cost", { precision: 14, scale:  2 }).default('0').notNull(),
	isActive: boolean("is_active").default(true).notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
	branchId: integer("branch_id"),
	barcode: varchar({ length: 64 }),
	sellPrice: numeric("sell_price", { precision: 14, scale:  2 }).default('0').notNull(),
	vatRate: numeric("vat_rate", { precision: 5, scale:  2 }).default('15').notNull(),
	reorderPoint: numeric("reorder_point", { precision: 12, scale:  3 }).default('0').notNull(),
}, (table) => [
	index("idx_inventory_items_tenant").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	uniqueIndex("inventory_items_tenant_barcode_uq").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.barcode.asc().nullsLast().op("text_ops")).where(sql`(barcode IS NOT NULL)`),
	uniqueIndex("inventory_items_tenant_sku_uq").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.sku.asc().nullsLast().op("text_ops")).where(sql`(sku IS NOT NULL)`),
	uniqueIndex("inventory_items_tenant_id_id_uq").on(table.tenantId, table.id),
	index("inventory_items_tenant_warehouse_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.warehouseId.asc().nullsLast().op("bool_ops"), table.isActive.asc().nullsLast().op("int4_ops")),
	foreignKey({
			columns: [table.tenantId, table.warehouseId],
			foreignColumns: [warehouses.tenantId, warehouses.id],
			name: "inventory_items_tenant_warehouse_fk"
		}).onDelete("restrict"),
]);

export const tenants = pgTable("tenants", {
	id: varchar({ length: 64 }).default('default').primaryKey().notNull(),
	name: varchar({ length: 256 }).default('Default Tenant').notNull(),
	plan: varchar({ length: 32 }).default('starter').notNull(),
	isActive: boolean("is_active").default(true).notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
// How a licensed goods carrier is identified to the Transport General
// Authority and to an insurer assessing a claim. Not an optional profile field.
commercialRegNo: varchar("commercial_reg_no", { length: 32 }),
  // Enabled module set per tenant, read by modules.canAccessRoute — the call
  // RouteGuard makes before rendering any page.
  settings: jsonb("settings").default({}).notNull(),
});

export const aiProviders = pgTable("ai_providers", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "ai_providers_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	name: varchar({ length: 128 }).notNull(),
	providerType: varchar("provider_type", { length: 32 }).notNull(),
	baseUrl: varchar("base_url", { length: 512 }),
	modelId: varchar("model_id", { length: 128 }),
	apiKeyHint: varchar("api_key_hint", { length: 8 }),
	apiKeyEncrypted: text("api_key_encrypted"),
	connectionStatus: varchar("connection_status", { length: 32 }).default('not_configured').notNull(),
	lastTestedAt: timestamp("last_tested_at", { mode: 'string' }),
	isActive: boolean("is_active").default(false).notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
	// Added by 0022_ai_provider_governance_columns.sql. aiProviders.ts already bound
	// all twelve in its SELECT, INSERT and UPDATE statements, so `list` failed with
	// 42703 undefined_column and the AI Providers screen could not render a row.
	// Money and rates are numeric rather than float so SAR amounts do not drift.
	displayName: varchar("display_name", { length: 200 }),
	modelName: varchar("model_name", { length: 128 }),
	apiEndpoint: varchar("api_endpoint", { length: 512 }),
	isDefault: boolean("is_default").default(false).notNull(),
	lastTestStatus: varchar("last_test_status", { length: 32 }),
	lastTestMessage: text("last_test_message"),
	totalRequests: integer("total_requests").default(0).notNull(),
	maxTokens: integer("max_tokens").default(4096).notNull(),
	temperature: numeric("temperature", { precision: 3, scale: 2 }).default('0.70').notNull(),
	costPer1kTokens: numeric("cost_per_1k_tokens", { precision: 10, scale: 4 }).default('0').notNull(),
	monthlyBudgetSar: numeric("monthly_budget_sar", { precision: 12, scale: 2 }).default('0').notNull(),
	monthlySpentSar: numeric("monthly_spent_sar", { precision: 12, scale: 2 }).default('0').notNull(),
}, (table) => [
	index("ai_providers_tenant_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	index("idx_ai_providers_tenant").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	// One default provider per tenant, enforced by the database rather than only by
	// the router's clear-then-set sequence, which a concurrent write could interleave.
	uniqueIndex("ai_providers_one_default_per_tenant").on(table.tenantId).where(sql`is_default`),
]);

export const aiUsageLog = pgTable("ai_usage_log", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "ai_usage_log_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	providerId: integer("provider_id"),
	modelId: varchar("model_id", { length: 128 }),
	promptTokens: integer("prompt_tokens").default(0).notNull(),
	completionTokens: integer("completion_tokens").default(0).notNull(),
	latencyMs: integer("latency_ms"),
	status: varchar({ length: 16 }).default('success').notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("ai_usage_tenant_created_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.providerId],
			foreignColumns: [aiProviders.id],
			name: "ai_usage_log_provider_id_fkey"
		}).onDelete("set null"),
]);

export const accountingPeriods = pgTable("accounting_periods", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "accounting_periods_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	name: varchar({ length: 128 }).notNull(),
	startDate: date("start_date").notNull(),
	endDate: date("end_date").notNull(),
	status: varchar({ length: 16 }).default('open').notNull(),
	closedBy: varchar("closed_by", { length: 256 }),
	closedAt: timestamp("closed_at", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
});

export const costCenters = pgTable("cost_centers", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "cost_centers_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	code: varchar({ length: 32 }).notNull(),
	name: varchar({ length: 128 }).notNull(),
	parentId: integer("parent_id"),
	isActive: boolean("is_active").default(true).notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.parentId],
			foreignColumns: [table.id],
			name: "cost_centers_parent_id_fkey"
		}).onDelete("set null"),
]);

export const attendanceRecords = pgTable("attendance_records", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "attendance_records_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	employeeId: integer("employee_id"),
	date: date().notNull(),
	checkIn: timestamp("check_in", { mode: 'string' }),
	checkOut: timestamp("check_out", { mode: 'string' }),
	status: varchar({ length: 16 }).default('present').notNull(),
	notes: text(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_attendance_employee_date").using("btree", table.employeeId.asc().nullsLast().op("int4_ops"), table.date.asc().nullsLast().op("int4_ops")),
	foreignKey({
			columns: [table.employeeId],
			foreignColumns: [employees.id],
			name: "attendance_records_employee_id_fkey"
		}).onDelete("cascade"),
]);

export const projects = pgTable("projects", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "projects_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	name: varchar({ length: 256 }).notNull(),
	description: text(),
	status: varchar({ length: 16 }).default('active').notNull(),
	startDate: date("start_date"),
	endDate: date("end_date"),
	budget: numeric({ precision: 14, scale:  2 }),
	spent: numeric({ precision: 14, scale:  2 }).default('0').notNull(),
	progress: integer().default(0).notNull(),
	manager: varchar({ length: 128 }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
});

export const projectTasks = pgTable("project_tasks", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "project_tasks_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	projectId: integer("project_id").notNull(),
	title: varchar({ length: 256 }).notNull(),
	description: text(),
	status: varchar({ length: 16 }).default('todo').notNull(),
	priority: varchar({ length: 16 }).default('medium').notNull(),
	dueDate: date("due_date"),
	assignedTo: integer("assigned_to"),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_project_tasks_project").using("btree", table.projectId.asc().nullsLast().op("int4_ops")),
	foreignKey({
			columns: [table.projectId],
			foreignColumns: [projects.id],
			name: "project_tasks_project_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assignedTo],
			foreignColumns: [employees.id],
			name: "project_tasks_assigned_to_fkey"
		}).onDelete("set null"),
]);

export const apiKeys = pgTable("api_keys", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "api_keys_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	name: varchar({ length: 128 }).notNull(),
	keyHash: varchar("key_hash", { length: 64 }).notNull(),
	keyHint: varchar("key_hint", { length: 8 }).notNull(),
	scopes: text().default('read').notNull(),
	isActive: boolean("is_active").default(true).notNull(),
	lastUsedAt: timestamp("last_used_at", { mode: 'string' }),
	expiresAt: timestamp("expires_at", { mode: 'string' }),
	createdBy: varchar("created_by", { length: 256 }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("api_keys_tenant_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	index("idx_api_keys_tenant").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
]);

export const integrationRegistry = pgTable("integration_registry", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "integration_registry_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	name: varchar({ length: 128 }).notNull(),
	integrationType: varchar("integration_type", { length: 64 }).notNull(),
	status: varchar({ length: 32 }).default('not_configured').notNull(),
	config: jsonb(),
	lastCheckedAt: timestamp("last_checked_at", { mode: 'string' }),
	lastCheckResult: varchar("last_check_result", { length: 16 }),
	isEnabled: boolean("is_enabled").default(false).notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_integration_registry_tenant").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	index("integration_registry_tenant_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
]);

export const storageObjects = pgTable("storage_objects", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "storage_objects_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	ownerOpenId: varchar("owner_open_id", { length: 256 }),
	provider: varchar({ length: 32 }).default('hrb').notNull(),
	storageKey: varchar("storage_key", { length: 512 }).notNull(),
	originalFilename: varchar("original_filename", { length: 255 }),
	contentType: varchar("content_type", { length: 128 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	sizeBytes: bigint("size_bytes", { mode: "number" }),
	checksumSha256: varchar("checksum_sha256", { length: 64 }),
	status: varchar({ length: 32 }).default('pending').notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("storage_objects_tenant_key_uq").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.storageKey.asc().nullsLast().op("text_ops")),
]);

export const mediaFiles = pgTable("media_files", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "media_files_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	storageObjectId: integer("storage_object_id"),
	entityType: varchar("entity_type", { length: 64 }),
	entityId: varchar("entity_id", { length: 128 }),
	purpose: varchar({ length: 64 }),
	uploadedBy: varchar("uploaded_by", { length: 256 }),
	metadata: jsonb(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("media_files_entity_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.entityType.asc().nullsLast().op("text_ops"), table.entityId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.storageObjectId],
			foreignColumns: [storageObjects.id],
			name: "media_files_storage_object_id_fkey"
		}).onDelete("restrict"),
]);

export const voiceTranscriptions = pgTable("voice_transcriptions", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "voice_transcriptions_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	storageObjectId: integer("storage_object_id"),
	requestedBy: varchar("requested_by", { length: 256 }),
	sourceLanguage: varchar("source_language", { length: 32 }),
	targetLanguage: varchar("target_language", { length: 32 }),
	transcript: text(),
	translation: text(),
	durationSeconds: numeric("duration_seconds", { precision: 12, scale:  3 }),
	provider: varchar({ length: 64 }),
	status: varchar({ length: 32 }).default('pending').notNull(),
	errorCode: varchar("error_code", { length: 64 }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	completedAt: timestamp("completed_at", { mode: 'string' }),
}, (table) => [
	index("voice_transcriptions_tenant_created_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.storageObjectId],
			foreignColumns: [storageObjects.id],
			name: "voice_transcriptions_storage_object_id_fkey"
		}).onDelete("restrict"),
]);

export const tenantMemberships = pgTable("tenant_memberships", {
	id: bigserial({ mode: "bigint" }).primaryKey().notNull(),
	userOpenId: varchar("user_open_id", { length: 256 }).notNull(),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	tenantRole: varchar("tenant_role", { length: 64 }).default('member').notNull(),
	status: varchar({ length: 16 }).default('active').notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("tenant_memberships_tenant_status_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops")),
	unique("tenant_memberships_user_open_id_key").on(table.userOpenId),
	check("tenant_memberships_status_check", sql`(status)::text = ANY ((ARRAY['active'::character varying, 'suspended'::character varying, 'revoked'::character varying])::text[])`),
	check("tenant_memberships_tenant_id_check", sql`((tenant_id)::text <> ''::text) AND (lower((tenant_id)::text) <> 'default'::text) AND ((tenant_id)::text <> '1'::text)`),
]);

export const tenantRegistrations = pgTable("tenant_registrations", {
	tenantId: varchar("tenant_id", { length: 64 }).primaryKey().notNull(),
	legalName: text("legal_name").notNull(),
	commercialRegistrationHash: varchar("commercial_registration_hash", { length: 128 }),
	verificationStatus: varchar("verification_status", { length: 24 }).default('PENDING').notNull(),
	verifiedAt: timestamp("verified_at", { withTimezone: true, mode: 'string' }),
	verifiedBy: varchar("verified_by", { length: 128 }),
	evidence: jsonb().default({}).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	check("tenant_registrations_verification_status_check", sql`(verification_status)::text = ANY ((ARRAY['PENDING'::character varying, 'VERIFYING'::character varying, 'VERIFIED'::character varying, 'REJECTED'::character varying, 'SUSPENDED'::character varying])::text[])`),
]);

export const tenantSubscriptions = pgTable("tenant_subscriptions", {
	tenantId: varchar("tenant_id", { length: 64 }).primaryKey().notNull(),
	planCode: varchar("plan_code", { length: 64 }).default('FULL_PLATFORM_TRIAL').notNull(),
	status: varchar({ length: 24 }).default('PENDING').notNull(),
	trialStart: timestamp("trial_start", { withTimezone: true, mode: 'string' }),
	trialEnd: timestamp("trial_end", { withTimezone: true, mode: 'string' }),
	activatedAt: timestamp("activated_at", { withTimezone: true, mode: 'string' }),
	suspendedAt: timestamp("suspended_at", { withTimezone: true, mode: 'string' }),
	autoRenew: boolean("auto_renew").default(false).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("tenant_subscriptions_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops"), table.trialEnd.asc().nullsLast().op("text_ops")),
	check("tenant_subscriptions_status_check", sql`(status)::text = ANY ((ARRAY['PENDING'::character varying, 'TRIAL'::character varying, 'ACTIVE'::character varying, 'PAST_DUE'::character varying, 'SUSPENDED'::character varying, 'CANCELLED'::character varying, 'EXPIRED'::character varying])::text[])`),
]);

export const legalDataAdmissions = pgTable("legal_data_admissions", {
	tenantId: varchar("tenant_id", { length: 64 }).primaryKey().notNull(),
	status: varchar({ length: 24 }).default('LOCKED').notNull(),
	isolationRevision: varchar("isolation_revision", { length: 64 }),
	privacyNoticeVersion: varchar("privacy_notice_version", { length: 64 }),
	dpaVersion: varchar("dpa_version", { length: 64 }),
	retentionPolicyVersion: varchar("retention_policy_version", { length: 64 }),
	incidentResponseVersion: varchar("incident_response_version", { length: 64 }),
	dataResidencyReviewed: boolean("data_residency_reviewed").default(false).notNull(),
	crossBorderProcessing: boolean("cross_border_processing").default(false).notNull(),
	voiceEnabled: boolean("voice_enabled").default(false).notNull(),
	locationEnabled: boolean("location_enabled").default(false).notNull(),
	aiExternalEnabled: boolean("ai_external_enabled").default(false).notNull(),
	approvedBy: varchar("approved_by", { length: 128 }),
	approvedAt: timestamp("approved_at", { withTimezone: true, mode: 'string' }),
	revokedAt: timestamp("revoked_at", { withTimezone: true, mode: 'string' }),
	evidence: jsonb().default({}).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("legal_data_admissions_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops"), table.updatedAt.desc().nullsFirst().op("text_ops")),
	check("legal_data_admissions_status_check", sql`(status)::text = ANY ((ARRAY['LOCKED'::character varying, 'VERIFYING'::character varying, 'APPROVED'::character varying, 'SUSPENDED'::character varying, 'REVOKED'::character varying])::text[])`),
]);

export const consentEvents = pgTable("consent_events", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "consent_events_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	userId: integer("user_id").notNull(),
	purpose: varchar({ length: 64 }).notNull(),
	policyVersion: varchar("policy_version", { length: 64 }).notNull(),
	status: varchar({ length: 16 }).notNull(),
	source: varchar({ length: 32 }).default('web').notNull(),
	correlationId: varchar("correlation_id", { length: 64 }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("consent_events_subject_idx").using("btree", table.tenantId.asc().nullsLast().op("int4_ops"), table.userId.asc().nullsLast().op("int4_ops"), table.purpose.asc().nullsLast().op("int4_ops"), table.createdAt.desc().nullsFirst().op("int4_ops")),
	check("consent_events_purpose_check", sql`(purpose)::text = ANY ((ARRAY['ai_external_processing'::character varying, 'voice_recording'::character varying, 'voice_external_processing'::character varying, 'precise_location'::character varying])::text[])`),
	check("consent_events_status_check", sql`(status)::text = ANY ((ARRAY['GRANTED'::character varying, 'REVOKED'::character varying])::text[])`),
]);

export const userPasswordCredentials = pgTable("user_password_credentials", {
	userId: integer("user_id").primaryKey().notNull(),
	passwordHash: text("password_hash").notNull(),
	passwordChangedAt: timestamp("password_changed_at", { mode: 'string' }).defaultNow().notNull(),
	mustChangePassword: boolean("must_change_password").default(false).notNull(),
	failedAttempts: integer("failed_attempts").default(0).notNull(),
	lockedUntil: timestamp("locked_until", { mode: 'string' }),
	lastSucceededAt: timestamp("last_succeeded_at", { mode: 'string' }),
	lastFailedAt: timestamp("last_failed_at", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("user_password_credentials_locked_until_idx").using("btree", table.lockedUntil.asc().nullsLast().op("timestamp_ops")).where(sql`(locked_until IS NOT NULL)`),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "user_password_credentials_user_id_fkey"
		}).onDelete("cascade"),
	check("user_password_credentials_hash_is_argon2id", sql`password_hash ~~ '$argon2id$%'::text`),
	check("user_password_credentials_attempts_non_negative", sql`failed_attempts >= 0`),
]);

export const inventoryMovements = pgTable("inventory_movements", {
	id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "inventory_movements_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
	itemId: integer("item_id").notNull(),
	movementType: varchar("movement_type", { length: 16 }).default('in').notNull(),
	quantity: numeric({ precision: 12, scale:  3 }).notNull(),
	reference: varchar({ length: 128 }),
	notes: text(),
	createdBy: varchar("created_by", { length: 256 }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	warehouseId: integer("warehouse_id"),
	quantityBefore: numeric("quantity_before", { precision: 12, scale:  3 }),
	quantityAfter: numeric("quantity_after", { precision: 12, scale:  3 }),
	unitCost: numeric("unit_cost", { precision: 14, scale:  2 }),
	unitPrice: numeric("unit_price", { precision: 14, scale:  2 }),
	journalEntryId: integer("journal_entry_id"),
	sourceSector: varchar("source_sector", { length: 32 }),
}, (table) => [
	index("idx_inventory_movements_item").using("btree", table.itemId.asc().nullsLast().op("int4_ops")),
	index("inventory_movements_tenant_item_created_idx").using("btree", table.tenantId.asc().nullsLast().op("int4_ops"), table.itemId.asc().nullsLast().op("int4_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.tenantId, table.itemId],
			foreignColumns: [inventoryItems.tenantId, inventoryItems.id],
			name: "inventory_movements_tenant_item_fk"
		}).onDelete("cascade"),
]);

export const serviceCatalog = pgTable("service_catalog", {
	serviceKey: varchar("service_key", { length: 128 }).primaryKey().notNull(),
	nameAr: varchar("name_ar", { length: 200 }).notNull(),
	nameEn: varchar("name_en", { length: 200 }).notNull(),
	requiredPermission: varchar("required_permission", { length: 128 }).notNull(),
	providerKind: varchar("provider_kind", { length: 32 }),
	requirements: jsonb(),
	estimatedCost: jsonb("estimated_cost"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
});

export const providerRegistry = pgTable("provider_registry", {
	providerId: varchar("provider_id", { length: 128 }).primaryKey().notNull(),
	tenantId: varchar("tenant_id", { length: 64 }),
	kind: varchar({ length: 32 }).notNull(),
	adapter: varchar({ length: 128 }).notNull(),
	secretRef: varchar("secret_ref", { length: 512 }),
	enabled: boolean().default(false).notNull(),
	priority: integer().default(100).notNull(),
	timeoutMs: integer("timeout_ms").default(5000).notNull(),
	maxAttempts: integer("max_attempts").default(2).notNull(),
	failureThreshold: integer("failure_threshold").default(3).notNull(),
	cooldownMs: integer("cooldown_ms").default(30000).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("provider_registry_tenant_kind_idx").using("btree", table.tenantId.asc().nullsLast().op("int4_ops"), table.kind.asc().nullsLast().op("int4_ops"), table.enabled.asc().nullsLast().op("int4_ops"), table.priority.asc().nullsLast().op("int4_ops")),
	check("provider_registry_timeout_ms_check", sql`(timeout_ms >= 100) AND (timeout_ms <= 120000)`),
	check("provider_registry_max_attempts_check", sql`(max_attempts >= 1) AND (max_attempts <= 3)`),
	check("provider_registry_failure_threshold_check", sql`(failure_threshold >= 1) AND (failure_threshold <= 20)`),
	check("provider_registry_cooldown_ms_check", sql`(cooldown_ms >= 1000) AND (cooldown_ms <= 3600000)`),
]);

export const serviceUsageLedger = pgTable("service_usage_ledger", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "service_usage_ledger_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	userId: varchar("user_id", { length: 256 }).notNull(),
	jobId: varchar("job_id", { length: 128 }).notNull(),
	providerId: varchar("provider_id", { length: 128 }).notNull(),
	quantity: numeric({ precision: 18, scale:  6 }).notNull(),
	unit: varchar({ length: 32 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	costMinor: bigint("cost_minor", { mode: "number" }).notNull(),
	currency: char({ length: 3 }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("service_usage_tenant_created_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	check("service_usage_ledger_quantity_check", sql`quantity >= (0)::numeric`),
	check("service_usage_ledger_cost_minor_check", sql`cost_minor >= 0`),
]);

export const subscriptionRequirements = pgTable("subscription_requirements", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "subscription_requirements_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	serviceKey: varchar("service_key", { length: 128 }).notNull(),
	providerKind: varchar("provider_kind", { length: 32 }).notNull(),
	status: varchar({ length: 16 }).default('OPEN').notNull(),
	requestedBy: varchar("requested_by", { length: 256 }).notNull(),
	notes: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("subscription_tenant_status_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.serviceKey],
			foreignColumns: [serviceCatalog.serviceKey],
			name: "subscription_requirements_service_key_fkey"
		}).onDelete("restrict"),
	check("subscription_requirements_status_check", sql`(status)::text = ANY ((ARRAY['OPEN'::character varying, 'SUBMITTED'::character varying, 'FULFILLED'::character varying, 'REJECTED'::character varying])::text[])`),
]);

export const purchaseOrderLines = pgTable("purchase_order_lines", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "purchase_order_lines_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	purchaseOrderId: bigint("purchase_order_id", { mode: "number" }).notNull(),
	itemId: integer("item_id").notNull(),
	description: varchar({ length: 255 }).notNull(),
	orderedQty: numeric("ordered_qty", { precision: 14, scale:  3 }).notNull(),
	receivedQty: numeric("received_qty", { precision: 14, scale:  3 }).default('0').notNull(),
	unitCost: numeric("unit_cost", { precision: 14, scale:  2 }).notNull(),
	vatRate: numeric("vat_rate", { precision: 5, scale:  2 }).default('15').notNull(),
	lineTotal: numeric("line_total", { precision: 16, scale:  2 }).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.purchaseOrderId],
			foreignColumns: [purchaseOrders.id],
			name: "purchase_order_lines_purchase_order_id_fkey"
		}).onDelete("restrict"),
	unique("purchase_order_lines_tenant_id_purchase_order_id_item_id_key").on(table.tenantId, table.purchaseOrderId, table.itemId),
	check("purchase_order_lines_received_qty_check", sql`received_qty >= (0)::numeric`),
	check("purchase_order_lines_ordered_qty_check", sql`ordered_qty > (0)::numeric`),
	check("purchase_order_lines_unit_cost_check", sql`unit_cost >= (0)::numeric`),
	check("purchase_order_lines_vat_rate_check", sql`(vat_rate >= (0)::numeric) AND (vat_rate <= (100)::numeric)`),
]);

export const salesOrderLines = pgTable("sales_order_lines", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "sales_order_lines_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	salesOrderId: bigint("sales_order_id", { mode: "number" }).notNull(),
	itemId: integer("item_id").notNull(),
	description: varchar({ length: 255 }).notNull(),
	quantity: numeric({ precision: 14, scale:  3 }).notNull(),
	returnedQty: numeric("returned_qty", { precision: 14, scale:  3 }).default('0').notNull(),
	unitPrice: numeric("unit_price", { precision: 14, scale:  2 }).notNull(),
	discount: numeric({ precision: 14, scale:  2 }).default('0').notNull(),
	vatRate: numeric("vat_rate", { precision: 5, scale:  2 }).default('15').notNull(),
	lineTotal: numeric("line_total", { precision: 16, scale:  2 }).notNull(),
}, (table) => [
	index("sales_order_lines_order_idx").using("btree", table.tenantId.asc().nullsLast().op("int8_ops"), table.salesOrderId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.salesOrderId],
			foreignColumns: [salesOrders.id],
			name: "sales_order_lines_sales_order_id_fkey"
		}).onDelete("restrict"),
	check("sales_order_lines_quantity_check", sql`quantity > (0)::numeric`),
	check("sales_order_lines_returned_qty_check", sql`returned_qty >= (0)::numeric`),
	check("sales_order_lines_unit_price_check", sql`unit_price >= (0)::numeric`),
	check("sales_order_lines_discount_check", sql`discount >= (0)::numeric`),
	check("sales_order_lines_vat_rate_check", sql`(vat_rate >= (0)::numeric) AND (vat_rate <= (100)::numeric)`),
]);

export const stockTransfers = pgTable("stock_transfers", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "stock_transfers_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	transferNumber: varchar("transfer_number", { length: 64 }).notNull(),
	sector: varchar({ length: 32 }).notNull(),
	sourceWarehouseId: integer("source_warehouse_id").notNull(),
	destinationWarehouseId: integer("destination_warehouse_id").notNull(),
	status: varchar({ length: 24 }).default('draft').notNull(),
	createdBy: varchar("created_by", { length: 256 }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	completedAt: timestamp("completed_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	unique("stock_transfers_tenant_id_transfer_number_key").on(table.tenantId, table.transferNumber),
	check("stock_transfers_check", sql`source_warehouse_id <> destination_warehouse_id`),
	check("stock_transfers_sector_check", sql`(sector)::text = ANY ((ARRAY['inventory'::character varying, 'spare_parts'::character varying, 'grocery'::character varying])::text[])`),
	check("stock_transfers_status_check", sql`(status)::text = ANY ((ARRAY['draft'::character varying, 'approved'::character varying, 'in_transit'::character varying, 'completed'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const stockTransferLines = pgTable("stock_transfer_lines", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "stock_transfer_lines_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	transferId: bigint("transfer_id", { mode: "number" }).notNull(),
	itemId: integer("item_id").notNull(),
	quantity: numeric({ precision: 14, scale:  3 }).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.transferId],
			foreignColumns: [stockTransfers.id],
			name: "stock_transfer_lines_transfer_id_fkey"
		}).onDelete("restrict"),
	check("stock_transfer_lines_quantity_check", sql`quantity > (0)::numeric`),
]);

export const stockCountLines = pgTable("stock_count_lines", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "stock_count_lines_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	stockCountId: bigint("stock_count_id", { mode: "number" }).notNull(),
	itemId: integer("item_id").notNull(),
	systemQty: numeric("system_qty", { precision: 14, scale:  3 }).notNull(),
	countedQty: numeric("counted_qty", { precision: 14, scale:  3 }).notNull(),
	varianceQty: numeric("variance_qty", { precision: 14, scale:  3 }).notNull(),
	posted: boolean().default(false).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.stockCountId],
			foreignColumns: [stockCounts.id],
			name: "stock_count_lines_stock_count_id_fkey"
		}).onDelete("restrict"),
	check("stock_count_lines_counted_qty_check", sql`counted_qty >= (0)::numeric`),
]);

export const sparePartReservations = pgTable("spare_part_reservations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "spare_part_reservations_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	partId: integer("part_id").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }),
	vehicleId: integer("vehicle_id"),
	quantity: integer().notNull(),
	status: varchar({ length: 20 }).default('reserved').notNull(),
	reservedBy: varchar("reserved_by", { length: 256 }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	releasedAt: timestamp("released_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("spare_part_reservations_tenant_part_idx").using("btree", table.tenantId.asc().nullsLast().op("int4_ops"), table.partId.asc().nullsLast().op("int4_ops"), table.status.asc().nullsLast().op("int4_ops")),
	foreignKey({
			columns: [table.partId],
			foreignColumns: [spareParts.id],
			name: "spare_part_reservations_part_id_fkey"
		}).onDelete("restrict"),
	check("spare_part_reservations_quantity_check", sql`quantity > 0`),
	check("spare_part_reservations_status_check", sql`(status)::text = ANY ((ARRAY['reserved'::character varying, 'issued'::character varying, 'released'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const workshopOrderParts = pgTable("workshop_order_parts", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "workshop_order_parts_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
	partId: integer("part_id").notNull(),
	quantity: integer().notNull(),
	unitPrice: numeric("unit_price", { precision: 14, scale:  2 }).default('0').notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	reservationId: bigint("reservation_id", { mode: "number" }),
}, (table) => [
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workshopOrders.id],
			name: "workshop_order_parts_work_order_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.partId],
			foreignColumns: [spareParts.id],
			name: "workshop_order_parts_part_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.reservationId],
			foreignColumns: [sparePartReservations.id],
			name: "workshop_order_parts_reservation_id_fkey"
		}).onDelete("restrict"),
	check("workshop_order_parts_quantity_check", sql`quantity > 0`),
]);

export const posReceipts = pgTable("pos_receipts", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "pos_receipts_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	receiptNumber: varchar("receipt_number", { length: 64 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	salesOrderId: bigint("sales_order_id", { mode: "number" }).notNull(),
	branchId: integer("branch_id"),
	cashierOpenId: varchar("cashier_open_id", { length: 256 }).notNull(),
	paymentMethod: varchar("payment_method", { length: 32 }).notNull(),
	amountReceived: numeric("amount_received", { precision: 16, scale:  2 }).notNull(),
	changeDue: numeric("change_due", { precision: 16, scale:  2 }).default('0').notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.salesOrderId],
			foreignColumns: [salesOrders.id],
			name: "pos_receipts_sales_order_id_fkey"
		}).onDelete("restrict"),
	unique("pos_receipts_tenant_id_receipt_number_key").on(table.tenantId, table.receiptNumber),
	check("pos_receipts_amount_received_check", sql`amount_received >= (0)::numeric`),
	check("pos_receipts_change_due_check", sql`change_due >= (0)::numeric`),
]);

export const purchaseOrders = pgTable("purchase_orders", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "purchase_orders_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	orderNumber: varchar("order_number", { length: 64 }).notNull(),
	sector: varchar({ length: 32 }).notNull(),
	supplierId: integer("supplier_id"),
	branchId: integer("branch_id"),
	warehouseId: integer("warehouse_id"),
	status: varchar({ length: 24 }).default('draft').notNull(),
	subtotal: numeric({ precision: 16, scale:  2 }).default('0').notNull(),
	taxTotal: numeric("tax_total", { precision: 16, scale:  2 }).default('0').notNull(),
	grandTotal: numeric("grand_total", { precision: 16, scale:  2 }).default('0').notNull(),
	notes: text(),
	createdBy: varchar("created_by", { length: 256 }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	approvedAt: timestamp("approved_at", { withTimezone: true, mode: 'string' }),
	receivedAt: timestamp("received_at", { withTimezone: true, mode: 'string' }),
	journalEntryId: integer("journal_entry_id"),
}, (table) => [
	index("purchase_orders_tenant_status_idx").using("btree", table.tenantId.asc().nullsLast().op("timestamptz_ops"), table.status.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	unique("purchase_orders_tenant_id_order_number_key").on(table.tenantId, table.orderNumber),
	check("purchase_orders_sector_check", sql`(sector)::text = ANY ((ARRAY['inventory'::character varying, 'spare_parts'::character varying, 'grocery'::character varying])::text[])`),
	check("purchase_orders_status_check", sql`(status)::text = ANY ((ARRAY['draft'::character varying, 'approved'::character varying, 'partially_received'::character varying, 'received'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const salesOrders = pgTable("sales_orders", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "sales_orders_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	saleNumber: varchar("sale_number", { length: 64 }).notNull(),
	sector: varchar({ length: 32 }).notNull(),
	customerId: integer("customer_id"),
	branchId: integer("branch_id"),
	warehouseId: integer("warehouse_id"),
	channel: varchar({ length: 24 }).default('counter').notNull(),
	status: varchar({ length: 24 }).default('draft').notNull(),
	subtotal: numeric({ precision: 16, scale:  2 }).default('0').notNull(),
	discountTotal: numeric("discount_total", { precision: 16, scale:  2 }).default('0').notNull(),
	taxTotal: numeric("tax_total", { precision: 16, scale:  2 }).default('0').notNull(),
	grandTotal: numeric("grand_total", { precision: 16, scale:  2 }).default('0').notNull(),
	paymentMethod: varchar("payment_method", { length: 32 }),
	externalReference: varchar("external_reference", { length: 128 }),
	createdBy: varchar("created_by", { length: 256 }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	completedAt: timestamp("completed_at", { withTimezone: true, mode: 'string' }),
	journalEntryId: integer("journal_entry_id"),
}, (table) => [
	index("sales_orders_tenant_status_idx").using("btree", table.tenantId.asc().nullsLast().op("timestamptz_ops"), table.status.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	unique("sales_orders_tenant_id_sale_number_key").on(table.tenantId, table.saleNumber),
	check("sales_orders_sector_check", sql`(sector)::text = ANY ((ARRAY['inventory'::character varying, 'spare_parts'::character varying, 'grocery'::character varying])::text[])`),
	check("sales_orders_channel_check", sql`(channel)::text = ANY ((ARRAY['counter'::character varying, 'pos'::character varying, 'online'::character varying, 'contract'::character varying, 'work_order'::character varying])::text[])`),
	check("sales_orders_status_check", sql`(status)::text = ANY ((ARRAY['draft'::character varying, 'confirmed'::character varying, 'completed'::character varying, 'partially_returned'::character varying, 'returned'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const stockCounts = pgTable("stock_counts", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "stock_counts_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	countNumber: varchar("count_number", { length: 64 }).notNull(),
	sector: varchar({ length: 32 }).notNull(),
	warehouseId: integer("warehouse_id"),
	status: varchar({ length: 24 }).default('open').notNull(),
	createdBy: varchar("created_by", { length: 256 }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	postedAt: timestamp("posted_at", { withTimezone: true, mode: 'string' }),
	journalEntryId: integer("journal_entry_id"),
}, (table) => [
	unique("stock_counts_tenant_id_count_number_key").on(table.tenantId, table.countNumber),
	check("stock_counts_sector_check", sql`(sector)::text = ANY ((ARRAY['inventory'::character varying, 'spare_parts'::character varying, 'grocery'::character varying])::text[])`),
	check("stock_counts_status_check", sql`(status)::text = ANY ((ARRAY['open'::character varying, 'counted'::character varying, 'posted'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const workshopOrders = pgTable("workshop_orders", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "workshop_orders_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	workOrderNumber: varchar("work_order_number", { length: 64 }).notNull(),
	vehicleId: integer("vehicle_id"),
	customerId: integer("customer_id"),
	branchId: integer("branch_id"),
	odometer: integer(),
	complaint: text(),
	diagnosis: text(),
	status: varchar({ length: 24 }).default('open').notNull(),
	assignedTo: integer("assigned_to"),
	createdBy: varchar("created_by", { length: 256 }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	completedAt: timestamp("completed_at", { withTimezone: true, mode: 'string' }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	salesOrderId: bigint("sales_order_id", { mode: "number" }),
}, (table) => [
	unique("workshop_orders_tenant_id_work_order_number_key").on(table.tenantId, table.workOrderNumber),
	check("workshop_orders_status_check", sql`(status)::text = ANY ((ARRAY['open'::character varying, 'diagnosing'::character varying, 'waiting_parts'::character varying, 'in_progress'::character varying, 'completed'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const tenantServices = pgTable("tenant_services", {
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	serviceKey: varchar("service_key", { length: 128 }).notNull(),
	status: varchar({ length: 32 }).notNull(),
	providerId: varchar("provider_id", { length: 128 }),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("tenant_services_status_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.serviceKey],
			foreignColumns: [serviceCatalog.serviceKey],
			name: "tenant_services_service_key_fkey"
		}).onDelete("restrict"),
	primaryKey({ columns: [table.tenantId, table.serviceKey], name: "tenant_services_pkey"}),
	check("tenant_services_status_check", sql`(status)::text = ANY ((ARRAY['AVAILABLE'::character varying, 'ENABLED'::character varying, 'NEEDS_SETUP'::character varying, 'NEEDS_CONNECTOR'::character varying, 'NEEDS_SUBSCRIPTION'::character varying, 'DISABLED'::character varying, 'FORBIDDEN'::character varying])::text[])`),
]);

export const serviceAuditEvents = pgTable("service_audit_events", {
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	sequence: bigint({ mode: "number" }).notNull(),
	actorId: varchar("actor_id", { length: 256 }).notNull(),
	action: varchar({ length: 128 }).notNull(),
	resourceType: varchar("resource_type", { length: 64 }).notNull(),
	resourceId: varchar("resource_id", { length: 128 }).notNull(),
	outcome: varchar({ length: 16 }).notNull(),
	metadata: jsonb(),
	previousHash: char("previous_hash", { length: 64 }).notNull(),
	eventHash: char("event_hash", { length: 64 }).notNull(),
	occurredAt: timestamp("occurred_at", { withTimezone: true, mode: 'string' }).notNull(),
}, (table) => [
	index("service_audit_tenant_time_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.occurredAt.asc().nullsLast().op("text_ops")),
	primaryKey({ columns: [table.tenantId, table.sequence], name: "service_audit_events_pkey"}),
	unique("service_audit_events_tenant_id_event_hash_key").on(table.tenantId, table.eventHash),
	check("service_audit_events_outcome_check", sql`(outcome)::text = ANY ((ARRAY['ALLOWED'::character varying, 'DENIED'::character varying, 'FAILED'::character varying])::text[])`),
]);

export const serviceJobs = pgTable("service_jobs", {
	jobId: varchar("job_id", { length: 128 }).notNull(),
	tenantId: varchar("tenant_id", { length: 64 }).notNull(),
	userId: varchar("user_id", { length: 256 }).notNull(),
	serviceKey: varchar("service_key", { length: 128 }).notNull(),
	idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
	status: varchar({ length: 32 }).notNull(),
	attempt: integer().default(0).notNull(),
	maxAttempts: integer("max_attempts").default(3).notNull(),
	approvalId: varchar("approval_id", { length: 128 }),
	errorCode: varchar("error_code", { length: 64 }),
	result: jsonb(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("service_jobs_status_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops"), table.updatedAt.asc().nullsLast().op("timestamptz_ops")),
	foreignKey({
			columns: [table.serviceKey],
			foreignColumns: [serviceCatalog.serviceKey],
			name: "service_jobs_service_key_fkey"
		}).onDelete("restrict"),
	primaryKey({ columns: [table.jobId, table.tenantId], name: "service_jobs_pkey"}),
	unique("service_jobs_tenant_id_service_key_idempotency_key_key").on(table.tenantId, table.serviceKey, table.idempotencyKey),
	check("service_jobs_status_check", sql`(status)::text = ANY ((ARRAY['PENDING_APPROVAL'::character varying, 'QUEUED'::character varying, 'RUNNING'::character varying, 'SUCCEEDED'::character varying, 'FAILED'::character varying, 'CANCELLED'::character varying])::text[])`),
	check("service_jobs_attempt_check", sql`attempt >= 0`),
	check("service_jobs_max_attempts_check", sql`(max_attempts >= 1) AND (max_attempts <= 3)`),
]);

// ══════════════════════════════════════════════════════════════════════════════
// Custody evidence chain: tracking -> incident -> claim
// drizzle/0012_tracking_incidents_insurance.sql
//
// These four tables were built after searching the deployed database for every
// plausible alternative and finding none; the search is recorded in
// release-evidence/MISSING_TABLES_DECISION.md. They are defined together because
// they form one chain rather than three features: a claim is provable only if it
// points at an incident, and an incident is provable only if the trip was being
// tracked. That chain is the evidentiary basis of a carrier's-liability policy.
// ══════════════════════════════════════════════════════════════════════════════

// ── Trip tracking: the GPS trail ──
// Coordinates are numeric, not float: an insurance dispute is settled on the
// recorded coordinate, and a floating-point approximation can differ by enough
// metres to matter. recordedAt (when the device observed the position) is kept
// separate from createdAt (when the platform received it), because offline
// buffering makes them differ and a claim needs the observation time.
export const tripTracking = pgTable("trip_tracking", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  tripId: integer("trip_id").notNull(),
  shipmentId: integer("shipment_id"),
  vehicleId: integer("vehicle_id"),
  latitude: numeric("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: numeric("longitude", { precision: 10, scale: 7 }).notNull(),
  speedKmh: numeric("speed_kmh", { precision: 6, scale: 2 }),
  headingDeg: numeric("heading_deg", { precision: 5, scale: 2 }),
  accuracyM: numeric("accuracy_m", { precision: 8, scale: 2 }),
  recordedAt: timestamp("recorded_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  source: varchar("source", {
    length: 32,
    enum: ["device", "manual", "gateway", "estimated"],
  }).default("device").notNull(),
});
export type TripTracking = typeof tripTracking.$inferSelect;
export type InsertTripTracking = typeof tripTracking.$inferInsert;

// ── Incidents: what went wrong ──
// resolvedAt IS NULL is the definition of an active incident, which is what
// dashboard.activeIncidents filters on and what the partial index serves.
export const incidents = pgTable("incidents", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  incidentNumber: varchar("incident_number", { length: 50 }).notNull(),
  incidentType: varchar("incident_type", {
    length: 32,
    enum: ["accident", "damage", "loss", "theft", "delay", "breakdown", "weather", "other"],
  }).notNull(),
  severity: varchar("severity", {
    length: 16,
    enum: ["low", "medium", "high", "critical"],
  }).default("medium").notNull(),
  tripId: integer("trip_id"),
  shipmentId: integer("shipment_id"),
  vehicleId: integer("vehicle_id"),
  driverId: integer("driver_id"),
  occurredAt: timestamp("occurred_at").notNull(),
  reportedAt: timestamp("reported_at").defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at"),
  locationDescription: varchar("location_description", { length: 255 }),
  latitude: numeric("latitude", { precision: 10, scale: 7 }),
  longitude: numeric("longitude", { precision: 10, scale: 7 }),
  description: text("description"),
  estimatedLoss: numeric("estimated_loss", { precision: 12, scale: 2 }),
  reportedBy: varchar("reported_by", { length: 64 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type Incident = typeof incidents.$inferSelect;
export type InsertIncident = typeof incidents.$inferInsert;

// ── Insurance claims ──
// incidentId is the link that makes a claim provable rather than asserted: the
// insurer asks which incident, and which tracking trail covers the moment it
// happened. The database enforces that an approved amount never exceeds the
// amount claimed, so no code path can approve more than was asked for.
export const insuranceClaims = pgTable("insurance_claims", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  claimNumber: varchar("claim_number", { length: 50 }).notNull(),
  policyRef: varchar("policy_ref", { length: 100 }),
  shipmentId: integer("shipment_id"),
  incidentId: integer("incident_id"),
  claimType: varchar("claim_type", {
    length: 32,
    enum: ["damage", "loss", "theft", "delay", "other"],
  }).notNull(),
  status: varchar("status", {
    length: 32,
    enum: ["draft", "submitted", "under_review", "approved", "rejected", "paid", "withdrawn"],
  }).default("draft").notNull(),
  claimedAmount: numeric("claimed_amount", { precision: 12, scale: 2 }).notNull(),
  approvedAmount: numeric("approved_amount", { precision: 12, scale: 2 }),
  deductible: numeric("deductible", { precision: 12, scale: 2 }),
  currency: varchar("currency", { length: 3 }).default("SAR").notNull(),
  incidentDate: timestamp("incident_date"),
  submittedAt: timestamp("submitted_at"),
  settledAt: timestamp("settled_at"),
  insurerName: varchar("insurer_name", { length: 150 }),
  insurerReference: varchar("insurer_reference", { length: 100 }),
  description: text("description"),
  rejectionReason: text("rejection_reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type InsuranceClaim = typeof insuranceClaims.$inferSelect;
export type InsertInsuranceClaim = typeof insuranceClaims.$inferInsert;

// ── Per-tenant coverage limits ──
// server/routers/insuranceClaims.ts hard-coded policyLimit: 1_000_000 and
// computed remaining coverage from it. A coverage ceiling belongs to a tenant's
// policy, not to the platform: a renegotiated contract or a second tenant would
// otherwise inherit the wrong ceiling silently. perShipmentLimit exists because
// carrier's-liability policies in the Saudi market typically carry both an
// aggregate ceiling and a per-consignment ceiling.
export const insurancePolicies = pgTable("insurance_policies", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  policyRef: varchar("policy_ref", { length: 100 }).notNull(),
  policyType: varchar("policy_type", {
    length: 48,
    enum: ["carrier_liability", "open_cargo", "goods_in_transit", "fleet", "other"],
  }).default("carrier_liability").notNull(),
  insurerName: varchar("insurer_name", { length: 150 }),
  coverageLimit: numeric("coverage_limit", { precision: 14, scale: 2 }).notNull(),
  perShipmentLimit: numeric("per_shipment_limit", { precision: 14, scale: 2 }),
  deductible: numeric("deductible", { precision: 12, scale: 2 }),
  currency: varchar("currency", { length: 3 }).default("SAR").notNull(),
  effectiveFrom: timestamp("effective_from").notNull(),
  effectiveTo: timestamp("effective_to"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type InsurancePolicy = typeof insurancePolicies.$inferSelect;
export type InsertInsurancePolicy = typeof insurancePolicies.$inferInsert;

// ════════════════════════════════════════════════════════════════════════════
// otp_codes — migrations 0015 and 0073
//
// server/auth/otp.ts is wired (auth/router.ts imports requestOtp and verifyOtp)
// and holds to a standard the suite enforces by name: HMAC-SHA-256 keyed on
// JWT_SECRET, crypto.randomInt, five-minute expiry, a five-attempt ceiling, and
// per-address and per-IP rate limits. It had no table to write to.
//
// This is what the platform's non-contact custody proof rests on: a one-time code
// sent to the owner's handset, standing as evidence that custody of the cargo and
// the cover attaching to it were accepted at a moment in time.
//
// Only the HMAC is stored. A code readable out of the database would prove
// nothing, since anyone with database access could present it as the recipient's.
// ════════════════════════════════════════════════════════════════════════════
export const otpCodes = pgTable("otp_codes", {
id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "otp_codes_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
email: varchar({ length: 320 }).notNull(),
codeHash: varchar("code_hash", { length: 64 }).notNull(),
purpose: varchar({ length: 64 }).notNull(),
expiresAt: timestamp("expires_at", { mode: 'date', withTimezone: true }).notNull(),
used: boolean().default(false).notNull(),
usedAt: timestamp("used_at", { mode: 'date', withTimezone: true }),
attempts: integer().default(0).notNull(),
maxAttempts: integer("max_attempts").default(5).notNull(),
ipAddress: varchar("ip_address", { length: 64 }),
tenantId: varchar("tenant_id", { length: 64 }),
createdAt: timestamp("created_at", { mode: 'date', withTimezone: true }).defaultNow().notNull(),
});

// ════════════════════════════════════════════════════════════════════════════
// role_permissions — migration 0016
//
// Read by server/auth/rbac.ts to resolve a role's permitted modules. Its author
// anticipated the table's absence and short-circuited the admin role so the owner
// was never locked out; delegated roles, however, resolved through a query with no
// table behind it and were granted nothing.
//
// Scoped per tenant: one organisation's definition of what an accountant may see
// is not another's, and a shared definition would leak the shape of one client's
// business into another's. rbac.ts filters the stored list against RBAC_MODULE_SET
// on read, so an unrecognised entry grants nothing even if written here.
// ════════════════════════════════════════════════════════════════════════════
export const rolePermissions = pgTable("role_permissions", {
id: integer().primaryKey().generatedAlwaysAsIdentity({ name: "role_permissions_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
tenantId: varchar("tenant_id", { length: 64 }).default('default').notNull(),
roleName: varchar("role_name", { length: 64 }).notNull(),
permissions: jsonb().$type<string[]>().default([]).notNull(),
description: varchar({ length: 500 }),
createdAt: timestamp("created_at", { mode: 'date' }).defaultNow().notNull(),
updatedAt: timestamp("updated_at", { mode: 'date' }).defaultNow().notNull(),
});

/**
 * Matching engine storage. server/engine/ already held matcher.ts, reputation.ts,
 * geo.ts, pricing.ts and visibility.ts with tests; only these tables were missing,
 * so a complete engine and a built page could never meet. See 0019.
 */
export const matchRequests = pgTable("match_requests", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  requestId: varchar("request_id", { length: 32 }).notNull().unique(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
  originLat: numeric("origin_lat", { precision: 10, scale: 7 }).notNull(),
  originLng: numeric("origin_lng", { precision: 10, scale: 7 }).notNull(),
  destLat: numeric("dest_lat", { precision: 10, scale: 7 }).notNull(),
  destLng: numeric("dest_lng", { precision: 10, scale: 7 }).notNull(),
  weightTon: numeric("weight_ton", { precision: 10, scale: 3 }).notNull(),
  volumeM3: numeric("volume_m3", { precision: 10, scale: 3 }),
  tempRequiredC: numeric("temp_required_c", { precision: 5, scale: 2 }),
  immediateDispatch: boolean("immediate_dispatch").default(true).notNull(),
  maxSearchRadiusKm: numeric("max_search_radius_km", { precision: 8, scale: 2 }).default("150").notNull(),
  requiredCapabilities: jsonb("required_capabilities").default([]).notNull(),
  status: varchar("status", {
    length: 24,
    enum: ["searching", "matched", "no_match", "expired", "cancelled"],
  }).default("searching").notNull(),
  matchCount: integer("match_count").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const matchResults = pgTable("match_results", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  requestId: varchar("request_id", { length: 32 }).notNull(),
  assetId: varchar("asset_id", { length: 64 }).notNull(),
  plateNo: varchar("plate_no", { length: 32 }),
  // Deliberately distinct from the requesting tenant on match_requests: a match
  // exists precisely because these two may differ.
  ownerTenantId: varchar("owner_tenant_id", { length: 64 }).notNull(),
  distanceToPickupKm: numeric("distance_to_pickup_km", { precision: 10, scale: 3 }),
  tripDistanceKm: numeric("trip_distance_km", { precision: 10, scale: 3 }),
  priceNet: numeric("price_net", { precision: 14, scale: 2 }),
  priceVat: numeric("price_vat", { precision: 14, scale: 2 }),
  priceTotal: numeric("price_total", { precision: 14, scale: 2 }),
  totalScore: numeric("total_score", { precision: 8, scale: 4 }),
  advanceBookingOnly: boolean("advance_booking_only").default(false).notNull(),
  status: varchar("status", {
    length: 24,
    enum: ["offered", "accepted", "declined", "expired", "withdrawn"],
  }).default("offered").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const assetRatings = pgTable("asset_ratings", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  sampleId: varchar("sample_id", { length: 32 }).notNull().unique(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
  ownerTenantId: varchar("owner_tenant_id", { length: 64 }).notNull(),
  assetId: varchar("asset_id", { length: 64 }),
  scoreSatisfaction: numeric("score_satisfaction", { precision: 3, scale: 2 }),
  scoreSpeed: numeric("score_speed", { precision: 3, scale: 2 }),
  scoreDelivery: numeric("score_delivery", { precision: 3, scale: 2 }),
  scoreEngagement: numeric("score_engagement", { precision: 3, scale: 2 }),
  // Untrusted until proven. The engine weights verified samples differently.
  verified: boolean("verified").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Reference geography, not tenant data: Riyadh's zones are the same for every carrier. */
export const marketZones = pgTable("market_zones", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  zoneCode: varchar("zone_code", { length: 32 }).notNull().unique(),
  labelAr: varchar("label_ar", { length: 128 }).notNull(),
  centerLat: numeric("center_lat", { precision: 10, scale: 7 }).notNull(),
  centerLng: numeric("center_lng", { precision: 10, scale: 7 }).notNull(),
  radiusKm: numeric("radius_km", { precision: 8, scale: 2 }).notNull(),
  zoneType: varchar("zone_type", { length: 32 }).notNull(),
  region: varchar("region", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * auditReadiness storage. See 0020. The five gates read real data; gate 5 unlocks only
 * when gates 1-4 pass, so an incomplete audit package cannot be exported.
 */
export const reconciliationItems = pgTable("reconciliation_items", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
  bankAccountRef: varchar("bank_account_ref", { length: 128 }).notNull(),
  statementDate: date("statement_date"),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: char("currency", { length: 3 }).default("SAR").notNull(),
  description: text("description"),
  journalEntryId: bigint("journal_entry_id", { mode: "number" }),
  // 'explained' is deliberately distinct from 'resolved': a difference someone has
  // accounted for in writing is not a difference that no longer exists.
  status: varchar("status", {
    length: 24,
    enum: ["unmatched", "explained", "resolved", "written_off"],
  }).default("unmatched").notNull(),
  explanation: text("explanation"),
  resolvedBy: integer("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const documents = pgTable("documents", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
  docType: varchar("doc_type", { length: 48 }).notNull(),
  title: varchar("title", { length: 255 }),
  storageKey: varchar("storage_key", { length: 512 }),
  // Gate 3 counts a document as covered when a content hash is present: without one a
  // stored object can be substituted and nothing would record it.
  sha256Hash: char("sha256_hash", { length: 64 }),
  fileHash: varchar("file_hash", { length: 128 }),
  mimeType: varchar("mime_type", { length: 128 }),
  sizeBytes: bigint("size_bytes", { mode: "number" }),
  entityType: varchar("entity_type", { length: 48 }),
  entityId: bigint("entity_id", { mode: "number" }),
  uploadedBy: integer("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Events captured but not yet posted — a voice note, a message, a transfer alert. An
 * obligation recorded informally and never posted is invisible in the ledger while still
 * being owed, which is what gate 4 exists to surface.
 */
export const pendingEvents = pgTable("pending_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).default("default").notNull(),
  eventType: varchar("event_type", {
    length: 32,
    enum: ["voice", "message", "transfer", "document", "manual"],
  }).notNull(),
  sourceRef: varchar("source_ref", { length: 255 }),
  summary: text("summary"),
  amount: numeric("amount", { precision: 14, scale: 2 }),
  currency: char("currency", { length: 3 }).default("SAR"),
  status: varchar("status", {
    length: 24,
    enum: ["pending", "needs_document", "posted", "dismissed"],
  }).default("pending").notNull(),
  resolvedRef: varchar("resolved_ref", { length: 255 }),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

// ── CUSTOMER DATA INGESTION CORE ────────────────────────────────────────────
// Append-oriented and tenant-bound common landing zone for the three sector
// contracts. It holds neither customer credentials nor client seed data.
export const intakeBatches = pgTable('intake_batches', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  batchId: varchar('batch_id', { length: 96 }).notNull(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  sourceId: varchar('source_id', { length: 128 }).notNull(),
  sourceVersion: integer('source_version'),
  sectorCode: varchar('sector_code', { length: 32 }).notNull(),
  status: varchar('status', { length: 32 }).notNull().default('DISCOVERED'),
  mappingVersion: integer('mapping_version').notNull().default(1),
  sourceChecksum: char('source_checksum', { length: 64 }),
  checkpoint: jsonb('checkpoint').notNull().default({ lastOrdinal: 0, state: 'DISCOVERED' }),
  expectedRecordCount: integer('expected_record_count'),
  stagedRecordCount: integer('staged_record_count').notNull().default(0),
  validRecordCount: integer('valid_record_count').notNull().default(0),
  quarantinedRecordCount: integer('quarantined_record_count').notNull().default(0),
  writtenRecordCount: integer('written_record_count').notNull().default(0),
  dryRunReport: jsonb('dry_run_report'),
  reconciliationSummary: jsonb('reconciliation_summary'),
  createdBy: integer('created_by').notNull(),
  acceptedBy: integer('accepted_by'),
  acceptedAt: bigint('accepted_at', { mode: 'number' }),
  rolledBackBy: integer('rolled_back_by'),
  rolledBackAt: bigint('rolled_back_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [
  uniqueIndex('intake_batches_tenant_batch_uq').on(table.tenantId, table.batchId),
  index('intake_batches_tenant_status_idx').on(table.tenantId, table.status, table.createdAt),
]);

export const intakeStagingRecords = pgTable('intake_staging_records', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  batchId: varchar('batch_id', { length: 96 }).notNull(),
  recordOrdinal: integer('record_ordinal').notNull(),
  externalId: varchar('external_id', { length: 255 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  checksum: char('checksum', { length: 64 }).notNull(),
  rawPayload: jsonb('raw_payload').notNull(),
  normalizedPayload: jsonb('normalized_payload'),
  provenance: jsonb('provenance').notNull().default({}),
  status: varchar('status', { length: 32 }).notNull().default('RAW'),
  validationErrors: jsonb('validation_errors').notNull().default([]),
  targetEntityType: varchar('target_entity_type', { length: 64 }),
  targetEntityId: bigint('target_entity_id', { mode: 'number' }),
  processedAt: bigint('processed_at', { mode: 'number' }),
  quarantinedAt: bigint('quarantined_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [
  uniqueIndex('intake_staging_tenant_batch_ordinal_uq').on(table.tenantId, table.batchId, table.recordOrdinal),
  uniqueIndex('intake_staging_tenant_batch_external_uq').on(table.tenantId, table.batchId, table.externalId),
  index('intake_staging_tenant_batch_status_idx').on(table.tenantId, table.batchId, table.status, table.recordOrdinal),
]);

export const intakeMappingRules = pgTable('intake_mapping_rules', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  sectorCode: varchar('sector_code', { length: 32 }).notNull(),
  mappingVersion: integer('mapping_version').notNull().default(1),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  sourceField: varchar('source_field', { length: 128 }).notNull(),
  targetField: varchar('target_field', { length: 128 }).notNull(),
  transformCode: varchar('transform_code', { length: 64 }),
  defaultValue: jsonb('default_value'),
  isRequired: boolean('is_required').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: integer('created_by').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

export const intakeReconciliationRuns = pgTable('intake_reconciliation_runs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  reconciliationId: varchar('reconciliation_id', { length: 96 }).notNull(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  batchId: varchar('batch_id', { length: 96 }).notNull(),
  sourceCount: integer('source_count').notNull().default(0),
  validCount: integer('valid_count').notNull().default(0),
  quarantinedCount: integer('quarantined_count').notNull().default(0),
  targetCount: integer('target_count').notNull().default(0),
  sourceTotals: jsonb('source_totals').notNull().default({}),
  targetTotals: jsonb('target_totals').notNull().default({}),
  variance: jsonb('variance').notNull().default({}),
  status: varchar('status', { length: 16 }).notNull(),
  createdBy: integer('created_by').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [
  uniqueIndex('intake_reconciliation_tenant_reconciliation_uq').on(table.tenantId, table.reconciliationId),
  index('intake_reconciliation_tenant_batch_idx').on(table.tenantId, table.batchId, table.createdAt),
]);

export const intakeAuditLog = pgTable('intake_audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  batchId: varchar('batch_id', { length: 96 }).notNull(),
  action: varchar('action', { length: 64 }).notNull(),
  actorId: integer('actor_id').notNull(),
  correlationId: varchar('correlation_id', { length: 96 }),
  detail: jsonb('detail').notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

export const intakeCanonicalWrites = pgTable('intake_canonical_writes', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  batchId: varchar('batch_id', { length: 96 }).notNull(),
  stagingRecordId: bigint('staging_record_id', { mode: 'number' }).notNull(),
  targetEntityType: varchar('target_entity_type', { length: 64 }).notNull(),
  targetEntityId: bigint('target_entity_id', { mode: 'number' }).notNull(),
  externalId: varchar('external_id', { length: 255 }).notNull(),
  checksum: char('checksum', { length: 64 }).notNull(),
  writtenAt: bigint('written_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  rolledBackAt: bigint('rolled_back_at', { mode: 'number' }),
  rolledBackBy: integer('rolled_back_by'),
});

export type IntakeBatch = typeof intakeBatches.$inferSelect;
export type IntakeStagingRecord = typeof intakeStagingRecords.$inferSelect;

// ── HRB Smart Edge / Intelligent Acquisition Layer ─────────────────────────
// This stores only the HRB-facing identity, consent reference, public key and
// receipt lineage. The customer's database URL, credentials and export paths
// stay exclusively on the customer-controlled local device.
export const smartEdgeConnections = pgTable('smart_edge_connections', {
  edgeId: uuid('edge_id').primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  edgeLabel: varchar('edge_label', { length: 128 }).notNull(),
  sectorCode: varchar('sector_code', { length: 32 }).notNull(),
  sourceKind: varchar('source_kind', { length: 32 }).notNull(),
  sourceFingerprint: char('source_fingerprint', { length: 64 }).notNull(),
  devicePublicKey: text('device_public_key').notNull(),
  requestedBranches: jsonb('requested_branches').notNull().default([]),
  consentReference: varchar('consent_reference', { length: 256 }).notNull(),
  connectionState: varchar('connection_state', { length: 32 }).notNull().default('PENDING_APPROVAL'),
  credentialHash: char('credential_hash', { length: 64 }).notNull(),
  credentialHint: char('credential_hint', { length: 4 }).notNull(),
  registeredBy: integer('registered_by').notNull(),
  approvedBy: integer('approved_by'),
  approvedAt: bigint('approved_at', { mode: 'number' }),
  suspendedAt: bigint('suspended_at', { mode: 'number' }),
  revokedAt: bigint('revoked_at', { mode: 'number' }),
  lastSeenAt: bigint('last_seen_at', { mode: 'number' }),
  latestSequence: bigint('latest_sequence', { mode: 'number' }).notNull().default(0),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [
  uniqueIndex('smart_edge_unique_tenant_label').on(table.tenantId, table.edgeLabel),
  uniqueIndex('smart_edge_unique_tenant_edge').on(table.tenantId, table.edgeId),
  index('smart_edge_connections_tenant_state_idx').on(table.tenantId, table.connectionState, table.createdAt),
]);

export const smartEdgeBatches = pgTable('smart_edge_batches', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  edgeId: uuid('edge_id').notNull(),
  intakeBatchId: varchar('intake_batch_id', { length: 96 }),
  edgeSequence: bigint('edge_sequence', { mode: 'number' }).notNull(),
  batchFingerprint: char('batch_fingerprint', { length: 64 }).notNull(),
  sourceCheckpoint: jsonb('source_checkpoint').notNull(),
  recordCount: integer('record_count').notNull(),
  acceptanceState: varchar('acceptance_state', { length: 32 }).notNull().default('RECEIVED'),
  receivedAt: bigint('received_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  stagedAt: bigint('staged_at', { mode: 'number' }),
  quarantinedAt: bigint('quarantined_at', { mode: 'number' }),
}, table => [
  uniqueIndex('smart_edge_batches_unique_sequence').on(table.tenantId, table.edgeId, table.edgeSequence),
  uniqueIndex('smart_edge_batches_unique_fingerprint').on(table.tenantId, table.edgeId, table.batchFingerprint),
  uniqueIndex('smart_edge_batches_unique_intake').on(table.tenantId, table.intakeBatchId),
  index('smart_edge_batches_tenant_edge_received_idx').on(table.tenantId, table.edgeId, table.receivedAt),
]);

export const smartEdgeQuarantine = pgTable('smart_edge_quarantine', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  edgeId: uuid('edge_id').notNull(),
  edgeSequence: bigint('edge_sequence', { mode: 'number' }),
  reasonCode: varchar('reason_code', { length: 96 }).notNull(),
  payloadFingerprint: char('payload_fingerprint', { length: 64 }).notNull(),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [index('smart_edge_quarantine_tenant_edge_idx').on(table.tenantId, table.edgeId, table.createdAt)]);

export const smartEdgeAuditLog = pgTable('smart_edge_audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  edgeId: uuid('edge_id').notNull(),
  actorType: varchar('actor_type', { length: 32 }).notNull(),
  actorReference: varchar('actor_reference', { length: 128 }).notNull(),
  action: varchar('action', { length: 96 }).notNull(),
  correlationId: uuid('correlation_id').notNull(),
  detail: jsonb('detail').notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [index('smart_edge_audit_tenant_edge_idx').on(table.tenantId, table.edgeId, table.createdAt)]);

export type SmartEdgeConnection = typeof smartEdgeConnections.$inferSelect;
export type SmartEdgeBatch = typeof smartEdgeBatches.$inferSelect;

// ── Sector intake completeness: logistics evidence and grocery payments ─────
export const tripEvents = pgTable('trip_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  tripId: integer('trip_id'),
  shipmentId: integer('shipment_id'),
  eventType: varchar('event_type', { length: 48 }).notNull(),
  eventCode: varchar('event_code', { length: 64 }),
  occurredAt: bigint('occurred_at', { mode: 'number' }).notNull(),
  latitude: numeric('latitude', { precision: 10, scale: 7 }),
  longitude: numeric('longitude', { precision: 10, scale: 7 }),
  metadata: jsonb('metadata').notNull().default({}),
  createdBy: integer('created_by'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [index('trip_events_tenant_trip_time_idx').on(table.tenantId, table.tripId, table.occurredAt)]);

export const coldChainProfiles = pgTable('cold_chain_profiles', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  shipmentId: integer('shipment_id').notNull(),
  minTemperatureC: numeric('min_temperature_c', { precision: 5, scale: 2 }),
  maxTemperatureC: numeric('max_temperature_c', { precision: 5, scale: 2 }),
  monitoringRequired: boolean('monitoring_required').notNull().default(false),
  sensorReference: varchar('sensor_reference', { length: 128 }),
  profileStatus: varchar('profile_status', { length: 24 }).notNull().default('ACTIVE'),
  createdBy: integer('created_by'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [uniqueIndex('cold_chain_tenant_shipment_uq').on(table.tenantId, table.shipmentId)]);

export const deliveryEvidence = pgTable('delivery_evidence', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  shipmentId: integer('shipment_id').notNull(),
  evidenceType: varchar('evidence_type', { length: 32 }).notNull(),
  evidenceReference: varchar('evidence_reference', { length: 255 }).notNull(),
  contentSha256: char('content_sha256', { length: 64 }),
  capturedAt: bigint('captured_at', { mode: 'number' }).notNull(),
  capturedBy: integer('captured_by'),
  recipientName: varchar('recipient_name', { length: 255 }),
  recipientOtpHash: char('recipient_otp_hash', { length: 64 }),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [uniqueIndex('delivery_evidence_tenant_ref_uq').on(table.tenantId, table.evidenceReference)]);

export const payments = pgTable('payments', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  customerId: integer('customer_id'),
  invoiceId: integer('invoice_id'),
  salesOrderId: integer('sales_order_id'),
  externalId: varchar('external_id', { length: 128 }).notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  currency: char('currency', { length: 3 }).notNull().default('SAR'),
  paymentMethod: varchar('payment_method', { length: 32 }).notNull(),
  paymentStatus: varchar('payment_status', { length: 24 }).notNull().default('PENDING'),
  paidAt: bigint('paid_at', { mode: 'number' }),
  referenceNumber: varchar('reference_number', { length: 128 }),
  metadata: jsonb('metadata').notNull().default({}),
  createdBy: integer('created_by'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
}, table => [uniqueIndex('payments_tenant_external_uq').on(table.tenantId, table.externalId)]);


// ── Owner Execution Bridge (drizzle/0030_owner_execution_bridge.sql) ──
// This ledger is global to the platform owner. It never accepts owner identity
// or provider credentials from the browser; those are resolved server-side.
export const ownerExecutionRequests = pgTable('owner_execution_requests', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  requestId: varchar('request_id', { length: 64 }).notNull().unique(),
  ownerUserId: integer('owner_user_id').notNull(),
  operationClass: varchar('operation_class', { length: 32 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  taskText: text('task_text').notNull(),
  taskSha256: char('task_sha256', { length: 64 }).notNull(),
  provider: varchar('provider', { length: 64 }),
  externalJobId: varchar('external_job_id', { length: 128 }),
  attemptCount: integer('attempt_count').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  recoveryState: varchar('recovery_state', { length: 32 }).notNull().default('NONE'),
  errorCode: varchar('error_code', { length: 128 }),
  receipt: jsonb('receipt').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index('owner_execution_requests_owner_created_idx').on(table.ownerUserId, table.createdAt),
  index('owner_execution_requests_status_created_idx').on(table.status, table.createdAt),
]);

// ── Trust Ledger + Decision Pulse (drizzle/0031_trust_ledger_decision_pulse.sql) ──
// These records never authorize a side effect. They prove evidence, independent
// gate outcomes, and the owner's decision before Owner Execution Bridge may act.
export const trustLedgerEntries = pgTable("trust_ledger_entries", {
  entryId: uuid("entry_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  chainId: uuid("chain_id").notNull(),
  sequenceNo: integer("sequence_no").notNull(),
  subjectType: varchar("subject_type", { length: 64 }).notNull(),
  subjectId: varchar("subject_id", { length: 128 }).notNull(),
  eventType: varchar("event_type", { length: 96 }).notNull(),
  actorKind: varchar("actor_kind", { length: 32 }).notNull(),
  actorId: varchar("actor_id", { length: 128 }).notNull(),
  dataClassification: varchar("data_classification", { length: 32 }).notNull(),
  sourceRefs: jsonb("source_refs").notNull().default(sql`'[]'::jsonb`),
  payloadSha256: varchar("payload_sha256", { length: 64 }).notNull(),
  previousEntryHash: varchar("previous_entry_hash", { length: 64 }),
  entryHash: varchar("entry_hash", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("trust_ledger_tenant_chain_sequence_uq").on(table.tenantId, table.chainId, table.sequenceNo),
  uniqueIndex("trust_ledger_tenant_entry_hash_uq").on(table.tenantId, table.entryHash),
  index("trust_ledger_tenant_subject_idx").on(table.tenantId, table.subjectType, table.subjectId, table.createdAt),
]);

export const decisionPulseCases = pgTable("decision_pulse_cases", {
  decisionId: uuid("decision_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  requestedBy: integer("requested_by").notNull(),
  domain: varchar("domain", { length: 64 }).notNull(),
  requestedAgentId: varchar("requested_agent_id", { length: 80 }),
  requestSummary: varchar("request_summary", { length: 1000 }).notNull(),
  requestSha256: varchar("request_sha256", { length: 64 }).notNull(),
  riskTier: varchar("risk_tier", { length: 16 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  evidenceSnapshotSha256: varchar("evidence_snapshot_sha256", { length: 64 }),
  trustChainId: uuid("trust_chain_id").notNull(),
  ownerDecisionReason: varchar("owner_decision_reason", { length: 1000 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  ownerDecidedAt: timestamp("owner_decided_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("decision_pulse_tenant_status_idx").on(table.tenantId, table.status, table.createdAt),
  index("decision_pulse_owner_idx").on(table.tenantId, table.requestedBy, table.createdAt),
]);

export const decisionPulseGateRuns = pgTable("decision_pulse_gate_runs", {
  gateRunId: uuid("gate_run_id").primaryKey(),
  decisionId: uuid("decision_id").notNull(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  gateCode: varchar("gate_code", { length: 32 }).notNull(),
  stageNo: smallint("stage_no").notNull(),
  isolationGroup: varchar("isolation_group", { length: 32 }).notNull(),
  evaluatorRef: varchar("evaluator_ref", { length: 96 }).notNull(),
  inputSnapshotSha256: varchar("input_snapshot_sha256", { length: 64 }).notNull(),
  sourceEvidenceSha256: varchar("source_evidence_sha256", { length: 64 }),
  outcome: varchar("outcome", { length: 16 }).notNull(),
  reasonCode: varchar("reason_code", { length: 96 }).notNull(),
  sealedAssessment: jsonb("sealed_assessment").notNull().default(sql`'{}'::jsonb`),
  resultSha256: varchar("result_sha256", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("decision_gate_decision_code_uq").on(table.decisionId, table.gateCode),
  uniqueIndex("decision_gate_decision_stage_uq").on(table.decisionId, table.stageNo),
  index("decision_gate_tenant_decision_idx").on(table.tenantId, table.decisionId, table.stageNo),
]);

export const decisionPulseProposals = pgTable("decision_pulse_proposals", {
  proposalId: uuid("proposal_id").primaryKey(),
  decisionId: uuid("decision_id").notNull(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  proposalSlot: smallint("proposal_slot").notNull(),
  originatingGate: varchar("originating_gate", { length: 32 }).notNull(),
  actionSummary: varchar("action_summary", { length: 1000 }).notNull(),
  rationaleSummary: varchar("rationale_summary", { length: 2000 }).notNull(),
  evidenceConfidence: smallint("evidence_confidence").notNull(),
  certaintyLabel: varchar("certainty_label", { length: 24 }).notNull(),
  requiredOwnerAction: varchar("required_owner_action", { length: 48 }).notNull(),
  prohibitions: jsonb("prohibitions").notNull().default(sql`'[]'::jsonb`),
  proposalSha256: varchar("proposal_sha256", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("decision_proposals_decision_slot_uq").on(table.decisionId, table.proposalSlot),
  uniqueIndex("decision_proposals_decision_gate_uq").on(table.decisionId, table.originatingGate),
  index("decision_proposals_tenant_decision_idx").on(table.tenantId, table.decisionId, table.proposalSlot),
]);

export type TrustLedgerEntry = typeof trustLedgerEntries.$inferSelect;
export type DecisionPulseCase = typeof decisionPulseCases.$inferSelect;
export type DecisionPulseGateRun = typeof decisionPulseGateRuns.$inferSelect;
export type DecisionPulseProposal = typeof decisionPulseProposals.$inferSelect;

// ── Manufacturing and agriculture intake foundation ─────────────────────────
export const manufacturingProducts = pgTable('manufacturing_products', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  sku: varchar('sku', { length: 128 }).notNull(),
  name: varchar('name', { length: 256 }).notNull(),
  category: varchar('category', { length: 128 }),
  unit: varchar('unit', { length: 32 }).notNull().default('piece'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('manufacturing_products_tenant_sku_uq').on(table.tenantId, table.sku),
  index('manufacturing_products_tenant_active_idx').on(table.tenantId, table.isActive, table.category),
]);

export const productionBatches = pgTable('production_batches', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  batchCode: varchar('batch_code', { length: 128 }).notNull(),
  productId: integer('product_id').notNull(),
  plannedQuantity: numeric('planned_quantity', { precision: 14, scale: 3 }),
  producedQuantity: numeric('produced_quantity', { precision: 14, scale: 3 }),
  status: varchar('status', { length: 32 }).notNull().default('PLANNED'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('production_batches_tenant_batch_uq').on(table.tenantId, table.batchCode),
  index('production_batches_tenant_status_idx').on(table.tenantId, table.status, table.createdAt),
]);

export const farmFields = pgTable('farm_fields', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  fieldCode: varchar('field_code', { length: 128 }).notNull(),
  name: varchar('name', { length: 256 }).notNull(),
  region: varchar('region', { length: 128 }),
  areaHectares: numeric('area_hectares', { precision: 12, scale: 3 }),
  irrigationType: varchar('irrigation_type', { length: 32 }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('farm_fields_tenant_code_uq').on(table.tenantId, table.fieldCode),
  index('farm_fields_tenant_active_idx').on(table.tenantId, table.isActive, table.region),
]);

export const cropCycles = pgTable('crop_cycles', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull(),
  cycleCode: varchar('cycle_code', { length: 128 }).notNull(),
  fieldId: integer('field_id').notNull(),
  cropType: varchar('crop_type', { length: 128 }).notNull(),
  cultivationMode: varchar('cultivation_mode', { length: 32 }).notNull(),
  plantedAt: date('planted_at'),
  expectedHarvestAt: date('expected_harvest_at'),
  status: varchar('status', { length: 32 }).notNull().default('PLANNED'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('crop_cycles_tenant_cycle_uq').on(table.tenantId, table.cycleCode),
  index('crop_cycles_tenant_status_idx').on(table.tenantId, table.status, table.cropType),
]);


// ── Owner / renter / property domain (0028) ───────────────────────────────
// Plaintext Saudi identity and Ejar contract numbers are intentionally absent.
// The application stores SHA-256 references plus optional last-four display hints.
export const realEstateParties = pgTable("real_estate_parties", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  partyRole: varchar("party_role", { length: 16, enum: ["OWNER", "RENTER"] }).notNull(),
  partyType: varchar("party_type", { length: 16, enum: ["INDIVIDUAL", "ORGANIZATION"] }).notNull(),
  displayName: varchar("display_name", { length: 200 }).notNull(),
  identityRefHash: char("identity_ref_hash", { length: 64 }).notNull(),
  identityLast4: char("identity_last4", { length: 4 }),
  mobileLast4: char("mobile_last4", { length: 4 }),
  verificationSource: varchar("verification_source", { length: 24, enum: ["EJAR", "BUSINESS_PLATFORM", "MANUAL_REVIEW"] }).default("MANUAL_REVIEW").notNull(),
  verificationStatus: varchar("verification_status", { length: 16, enum: ["PENDING", "VERIFIED", "REJECTED", "SUSPENDED"] }).default("PENDING").notNull(),
  verificationEvidenceHash: char("verification_evidence_hash", { length: 64 }),
  verifiedBy: integer("verified_by"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  recordStatus: varchar("record_status", { length: 16, enum: ["ACTIVE", "ARCHIVED", "DUPLICATE"] }).default("ACTIVE").notNull(),
  duplicateOfId: bigint("duplicate_of_id", { mode: "number" }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: integer("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("real_estate_parties_tenant_id_id_uq").on(table.tenantId, table.id),
  unique("real_estate_parties_tenant_identity_role_uq").on(table.tenantId, table.partyRole, table.identityRefHash),
  index("real_estate_parties_tenant_status_idx").on(table.tenantId, table.partyRole, table.recordStatus),
  check("real_estate_parties_identity_hash_ck", sql`${table.identityRefHash} ~ '^[0-9a-f]{64}$'`),
]);

export const realEstateProperties = pgTable("real_estate_properties", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  propertyRef: varchar("property_ref", { length: 64 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  city: varchar("city", { length: 100 }).notNull(),
  district: varchar("district", { length: 120 }),
  nationalAddressShortCode: varchar("national_address_short_code", { length: 16 }),
  usageType: varchar("usage_type", { length: 24, enum: ["RESIDENTIAL", "COMMERCIAL", "MIXED", "WAREHOUSE"] }).notNull(),
  recordStatus: varchar("record_status", { length: 16, enum: ["ACTIVE", "ARCHIVED", "DUPLICATE"] }).default("ACTIVE").notNull(),
  duplicateOfId: bigint("duplicate_of_id", { mode: "number" }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: integer("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("real_estate_properties_tenant_id_id_uq").on(table.tenantId, table.id),
  unique("real_estate_properties_ref_uq").on(table.tenantId, table.propertyRef),
  index("real_estate_properties_tenant_status_idx").on(table.tenantId, table.recordStatus),
]);

export const realEstateUnits = pgTable("real_estate_units", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  propertyId: bigint("property_id", { mode: "number" }).notNull(),
  unitRef: varchar("unit_ref", { length: 64 }).notNull(),
  unitType: varchar("unit_type", { length: 24, enum: ["APARTMENT", "VILLA", "OFFICE", "SHOP", "WAREHOUSE", "OTHER"] }).notNull(),
  occupancyStatus: varchar("occupancy_status", { length: 16, enum: ["VACANT", "OCCUPIED", "RESERVED", "INACTIVE"] }).default("VACANT").notNull(),
  recordStatus: varchar("record_status", { length: 16, enum: ["ACTIVE", "ARCHIVED"] }).default("ACTIVE").notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: integer("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("real_estate_units_tenant_id_id_uq").on(table.tenantId, table.id),
  unique("real_estate_units_property_ref_uq").on(table.tenantId, table.propertyId, table.unitRef),
  index("real_estate_units_tenant_property_idx").on(table.tenantId, table.propertyId, table.occupancyStatus),
  foreignKey({
    columns: [table.tenantId, table.propertyId],
    foreignColumns: [realEstateProperties.tenantId, realEstateProperties.id],
    name: "real_estate_units_property_fk",
  }),
]);

export const propertyOwnerships = pgTable("property_ownerships", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  ownerPartyId: bigint("owner_party_id", { mode: "number" }).notNull(),
  propertyId: bigint("property_id", { mode: "number" }).notNull(),
  ownershipStatus: varchar("ownership_status", { length: 16, enum: ["ACTIVE", "ENDED", "DISPUTED"] }).default("ACTIVE").notNull(),
  validFrom: date("valid_from").notNull(),
  validTo: date("valid_to"),
  evidenceRefHash: char("evidence_ref_hash", { length: 64 }),
  createdBy: integer("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("property_ownerships_tenant_property_idx").on(table.tenantId, table.propertyId, table.ownershipStatus),
  foreignKey({
    columns: [table.tenantId, table.ownerPartyId],
    foreignColumns: [realEstateParties.tenantId, realEstateParties.id],
    name: "property_ownerships_owner_fk",
  }),
  foreignKey({
    columns: [table.tenantId, table.propertyId],
    foreignColumns: [realEstateProperties.tenantId, realEstateProperties.id],
    name: "property_ownerships_property_fk",
  }),
]);

export const realEstateLeases = pgTable("real_estate_leases", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  propertyId: bigint("property_id", { mode: "number" }).notNull(),
  unitId: bigint("unit_id", { mode: "number" }).notNull(),
  ownerPartyId: bigint("owner_party_id", { mode: "number" }).notNull(),
  renterPartyId: bigint("renter_party_id", { mode: "number" }).notNull(),
  contractRefHash: char("contract_ref_hash", { length: 64 }).notNull(),
  contractRefLast4: char("contract_ref_last4", { length: 4 }),
  contractSource: varchar("contract_source", { length: 16, enum: ["EJAR", "INTERNAL"] }).default("INTERNAL").notNull(),
  certificationStatus: varchar("certification_status", { length: 16, enum: ["UNVERIFIED", "PENDING", "CERTIFIED", "REJECTED", "CANCELLED"] }).default("UNVERIFIED").notNull(),
  certificationEvidenceHash: char("certification_evidence_hash", { length: 64 }),
  certifiedBy: integer("certified_by"),
  certifiedAt: timestamp("certified_at", { withTimezone: true }),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  annualRent: numeric("annual_rent", { precision: 14, scale: 2 }).notNull(),
  currency: char("currency", { length: 3 }).default("SAR").notNull(),
  leaseStatus: varchar("lease_status", { length: 16, enum: ["DRAFT", "ACTIVE", "ENDED", "CANCELLED"] }).default("DRAFT").notNull(),
  createdBy: integer("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique("real_estate_leases_tenant_id_id_uq").on(table.tenantId, table.id),
  unique("real_estate_leases_contract_uq").on(table.tenantId, table.contractRefHash),
  index("real_estate_leases_tenant_unit_dates_idx").on(table.tenantId, table.unitId, table.startDate, table.endDate, table.leaseStatus),
  foreignKey({
    columns: [table.tenantId, table.propertyId],
    foreignColumns: [realEstateProperties.tenantId, realEstateProperties.id],
    name: "real_estate_leases_property_fk",
  }),
  foreignKey({
    columns: [table.tenantId, table.unitId],
    foreignColumns: [realEstateUnits.tenantId, realEstateUnits.id],
    name: "real_estate_leases_unit_fk",
  }),
  foreignKey({
    columns: [table.tenantId, table.ownerPartyId],
    foreignColumns: [realEstateParties.tenantId, realEstateParties.id],
    name: "real_estate_leases_owner_fk",
  }),
  foreignKey({
    columns: [table.tenantId, table.renterPartyId],
    foreignColumns: [realEstateParties.tenantId, realEstateParties.id],
    name: "real_estate_leases_renter_fk",
  }),
]);

export type RealEstateParty = typeof realEstateParties.$inferSelect;
export type RealEstateProperty = typeof realEstateProperties.$inferSelect;
export type RealEstateUnit = typeof realEstateUnits.$inferSelect;
export type PropertyOwnership = typeof propertyOwnerships.$inferSelect;
export type RealEstateLease = typeof realEstateLeases.$inferSelect;


// ── Retail operational controls (migration 0045) ───────────────────────────
// A user may receive only a tenant-bound, branch/drawer/warehouse constrained
// operating role.  Revocation is represented by state, never by deletion.
export const retailUserAccessScopes = pgTable("retail_user_access_scopes", {
  scopeId: uuid("scope_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  userOpenId: varchar("user_open_id", { length: 256 }).notNull(),
  roleKey: varchar("role_key", { length: 48 }).notNull(),
  branchId: integer("branch_id"),
  warehouseId: integer("warehouse_id"),
  cashDrawerRef: varchar("cash_drawer_ref", { length: 96 }),
  permittedActions: jsonb("permitted_actions").$type<string[]>().notNull().default([]),
  requestLimit: numeric("request_limit", { precision: 14, scale: 2 }),
  activeFrom: timestamp("active_from", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  status: varchar("status", { length: 16 }).notNull().default("ACTIVE"),
  grantedBy: integer("granted_by").notNull(),
  revokedBy: integer("revoked_by"),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("retail_scope_tenant_scope_uq").on(table.tenantId, table.scopeId),
  index("retail_user_access_scopes_tenant_user_idx").on(table.tenantId, table.userOpenId, table.status, table.expiresAt),
]);

// An owner authorization tells an operational user that a decision is ready,
// without exposing the approving identity or the owner's unrelated dashboard.
export const retailOwnerAuthorizations = pgTable("retail_owner_authorizations", {
  authorizationId: uuid("authorization_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  authorizationType: varchar("authorization_type", { length: 40 }).notNull(),
  subjectRef: varchar("subject_ref", { length: 128 }).notNull(),
  requestedBy: integer("requested_by").notNull(),
  state: varchar("state", { length: 16 }).notNull().default("PENDING"),
  requestedAmount: numeric("requested_amount", { precision: 14, scale: 2 }),
  amountLimit: numeric("amount_limit", { precision: 14, scale: 2 }),
  requestedScope: jsonb("requested_scope").notNull().default({}),
  reason: varchar("reason", { length: 1000 }).notNull(),
  approverId: integer("approver_id"),
  decisionNote: varchar("decision_note", { length: 1000 }),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("retail_owner_authorizations_tenant_authorization_uq").on(table.tenantId, table.authorizationId),
  uniqueIndex("retail_owner_authorizations_subject_once_uq").on(table.tenantId, table.authorizationType, table.subjectRef),
  index("retail_owner_authorizations_owner_queue_idx").on(table.tenantId, table.state, table.expiresAt, table.requestedAt),
]);

export type RetailUserAccessScope = typeof retailUserAccessScopes.$inferSelect;
export type RetailOwnerAuthorization = typeof retailOwnerAuthorizations.$inferSelect;


// ── Retail purchase workflow (migration 0046) ──────────────────────────────
export const retailPurchaseRequests = pgTable("retail_purchase_requests", {
  requestId: uuid("request_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  requestNumber: varchar("request_number", { length: 64 }).notNull(),
  branchId: integer("branch_id").notNull(),
  warehouseId: integer("warehouse_id"),
  supplierId: integer("supplier_id"),
  requestedBy: integer("requested_by").notNull(),
  requestedAmount: numeric("requested_amount", { precision: 14, scale: 2 }).notNull(),
  currency: char("currency", { length: 3 }).notNull().default("SAR"),
  reason: varchar("reason", { length: 1000 }).notNull(),
  status: varchar("status", { length: 24 }).notNull().default("PENDING_OWNER"),
  ownerAuthorizationId: uuid("owner_authorization_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelledBy: integer("cancelled_by"),
}, table => [
  uniqueIndex("retail_purchase_request_tenant_request_uq").on(table.tenantId, table.requestId),
  uniqueIndex("retail_purchase_request_tenant_number_uq").on(table.tenantId, table.requestNumber),
  index("retail_purchase_request_tenant_status_idx").on(table.tenantId, table.branchId, table.status, table.createdAt),
]);

export const retailPurchaseRequestLines = pgTable("retail_purchase_request_lines", {
  lineId: bigserial("line_id", { mode: "number" }).primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  requestId: uuid("request_id").notNull(),
  itemId: integer("item_id"),
  description: varchar("description", { length: 500 }).notNull(),
  requestedQuantity: numeric("requested_quantity", { precision: 12, scale: 3 }).notNull(),
  expectedUnitCost: numeric("expected_unit_cost", { precision: 14, scale: 2 }).notNull(),
  receivedQuantity: numeric("received_quantity", { precision: 12, scale: 3 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [index("retail_purchase_lines_tenant_request_idx").on(table.tenantId, table.requestId)]);

export const retailGoodsReceipts = pgTable("retail_goods_receipts", {
  receiptId: uuid("receipt_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  requestId: uuid("request_id").notNull(),
  branchId: integer("branch_id").notNull(),
  warehouseId: integer("warehouse_id"),
  receiptNumber: varchar("receipt_number", { length: 64 }).notNull(),
  supplierInvoiceRef: varchar("supplier_invoice_ref", { length: 128 }).notNull(),
  idempotencyKey: uuid("idempotency_key"),
  receivedAmount: numeric("received_amount", { precision: 14, scale: 2 }).notNull(),
  receivedBy: integer("received_by").notNull(),
  status: varchar("status", { length: 24 }).notNull().default("PENDING_MATCH"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedBy: integer("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("retail_goods_receipt_tenant_receipt_uq").on(table.tenantId, table.receiptId),
  uniqueIndex("retail_goods_receipt_tenant_number_uq").on(table.tenantId, table.receiptNumber),
  uniqueIndex("retail_goods_receipt_tenant_invoice_uq").on(table.tenantId, table.supplierInvoiceRef),
  uniqueIndex("retail_goods_receipts_tenant_idempotency_uq").on(table.tenantId, table.idempotencyKey).where(sql`${table.idempotencyKey} is not null`),
  index("retail_goods_receipts_tenant_status_idx").on(table.tenantId, table.branchId, table.status, table.receivedAt),
]);

export const retailGoodsReceiptLines = pgTable("retail_goods_receipt_lines", {
  lineId: bigserial("line_id", { mode: "number" }).primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  receiptId: uuid("receipt_id").notNull(),
  requestLineId: bigint("request_line_id", { mode: "number" }).notNull(),
  receivedQuantity: numeric("received_quantity", { precision: 12, scale: 3 }).notNull(),
  actualUnitCost: numeric("actual_unit_cost", { precision: 14, scale: 2 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const retailPaymentRequests = pgTable("retail_payment_requests", {
  paymentRequestId: uuid("payment_request_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  receiptId: uuid("receipt_id").notNull(),
  supplierInvoiceRef: varchar("supplier_invoice_ref", { length: 128 }).notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  requestedBy: integer("requested_by").notNull(),
  status: varchar("status", { length: 24 }).notNull().default("PENDING_OWNER"),
  ownerAuthorizationId: uuid("owner_authorization_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [index("retail_payment_requests_owner_queue_idx").on(table.tenantId, table.status, table.createdAt)]);

export const retailShiftClosures = pgTable("retail_shift_closures", {
  closureId: uuid("closure_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  branchId: integer("branch_id").notNull(),
  cashDrawerRef: varchar("cash_drawer_ref", { length: 96 }).notNull(),
  shiftRef: varchar("shift_ref", { length: 96 }).notNull(),
  cashierUserId: integer("cashier_user_id").notNull(),
  declaredCash: numeric("declared_cash", { precision: 14, scale: 2 }).notNull(),
  declaredCard: numeric("declared_card", { precision: 14, scale: 2 }).notNull().default("0"),
  status: varchar("status", { length: 24 }).notNull().default("PENDING_REVIEW"),
  reviewerUserId: integer("reviewer_user_id"),
  reviewerNote: varchar("reviewer_note", { length: 1000 }),
  closedAt: timestamp("closed_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("retail_shift_closure_tenant_closure_uq").on(table.tenantId, table.closureId),
  uniqueIndex("retail_shift_closure_unique_shift_uq").on(table.tenantId, table.branchId, table.cashDrawerRef, table.shiftRef),
  index("retail_shift_closure_tenant_status_idx").on(table.tenantId, table.branchId, table.status, table.closedAt),
]);


// ── Retail connector contract catalogue ────────────────────────────────────
// Only non-secret evidence metadata belongs here. Provider credentials, URLs,
// camera media and source payloads are deliberately excluded.
export const retailConnectorContracts = pgTable("retail_connector_contracts", {
  contractId: uuid("contract_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  profileId: uuid("profile_id").notNull(),
  providerKey: varchar("provider_key", { length: 48 }).notNull(),
  providerLabel: varchar("provider_label", { length: 160 }),
  adapterMode: varchar("adapter_mode", { length: 32 }).notNull(),
  state: varchar("state", { length: 32 }).notNull().default("PENDING_VENDOR_EVIDENCE"),
  documentationHash: char("documentation_hash", { length: 64 }),
  approvedAdapterRef: varchar("approved_adapter_ref", { length: 128 }),
  syntheticTestedAt: timestamp("synthetic_tested_at", { withTimezone: true }),
  approvedBy: integer("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  createdBy: integer("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("retail_connector_contract_tenant_contract_uq").on(table.tenantId, table.contractId),
  uniqueIndex("retail_connector_contract_tenant_profile_uq").on(table.tenantId, table.profileId),
  index("retail_connector_contracts_tenant_state_idx").on(table.tenantId, table.state, table.createdAt),
]);

// ── Operations orchestrator persistence (migration 0062) ──────────────────
export const operationsTransactions = pgTable("operations_transactions", {
  transactionId: uuid("transaction_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  currentState: varchar("current_state", {
    length: 32,
    enum: ["REGISTERED", "IN_OPERATIONS_QUEUE", "PROCESSING", "QUALITY_CHECK", "COMPLETED", "FAILED", "ESCALATED"],
  }).notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("operations_transactions_tenant_state_idx").on(table.tenantId, table.currentState, table.updatedAt),
  unique("operations_transactions_tenant_transaction_uq").on(table.tenantId, table.transactionId),
  check("operations_transactions_state_check", sql`${table.currentState} IN ('REGISTERED', 'IN_OPERATIONS_QUEUE', 'PROCESSING', 'QUALITY_CHECK', 'COMPLETED', 'FAILED', 'ESCALATED')`),
  check("operations_transactions_version_check", sql`${table.version} > 0`),
]);

export const operationsIdempotency = pgTable("operations_idempotency", {
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
  requestHash: char("request_hash", { length: 64 }).notNull(),
  transactionId: uuid("transaction_id").notNull(),
  status: varchar("status", { length: 32, enum: ["PROCESSING", "COMPLETED", "FAILED"] }).notNull().default("PROCESSING"),
  resultJson: jsonb("result_json").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  primaryKey({ columns: [table.tenantId, table.idempotencyKey], name: "operations_idempotency_pkey" }),
  unique("operations_idempotency_transaction_uq").on(table.transactionId),
  index("operations_idempotency_tenant_status_idx").on(table.tenantId, table.status, table.updatedAt),
  check("operations_idempotency_status_check", sql`${table.status} IN ('PROCESSING', 'COMPLETED', 'FAILED')`),
  foreignKey({
    columns: [table.tenantId, table.transactionId],
    foreignColumns: [operationsTransactions.tenantId, operationsTransactions.transactionId],
    name: "operations_idempotency_transaction_fk",
  }).onDelete("restrict"),
]);

export const operationsAuditEvents = pgTable("operations_audit_events", {
  eventId: bigserial("event_id", { mode: "number" }).primaryKey(),
  transactionId: uuid("transaction_id").notNull(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  eventType: varchar("event_type", { length: 64 }).notNull(),
  fromState: varchar("from_state", { length: 32 }),
  toState: varchar("to_state", { length: 32 }),
  stage: varchar("stage", { length: 64 }).notNull(),
  statusCode: varchar("status_code", { length: 64 }).notNull(),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("operations_audit_events_tenant_txn_idx").on(table.tenantId, table.transactionId, table.createdAt),
  foreignKey({
    columns: [table.tenantId, table.transactionId],
    foreignColumns: [operationsTransactions.tenantId, operationsTransactions.transactionId],
    name: "operations_audit_events_transaction_fk",
  }).onDelete("restrict"),
]);

export const operationsOutbox = pgTable("operations_outbox", {
  outboxId: bigserial("outbox_id", { mode: "number" }).primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  transactionId: uuid("transaction_id").notNull(),
  eventType: varchar("event_type", { length: 64 }).notNull(),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull(),
  processed: boolean("processed").notNull().default(false),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("operations_outbox_unprocessed_idx").on(table.createdAt).where(sql`${table.processed} = false`),
  index("operations_outbox_tenant_txn_idx").on(table.tenantId, table.transactionId, table.createdAt),
  check("operations_outbox_attempts_check", sql`${table.attempts} >= 0`),
  foreignKey({
    columns: [table.tenantId, table.transactionId],
    foreignColumns: [operationsTransactions.tenantId, operationsTransactions.transactionId],
    name: "operations_outbox_transaction_fk",
  }).onDelete("restrict"),
]);

export {
  subscriptionItems,
  subscriptionSpendApprovals,
  subscriptionSyncReceipts,
} from "../server/services/subscriptions-vault/schema";

export type OperationsTransaction = typeof operationsTransactions.$inferSelect;
export type OperationsIdempotencyRecord = typeof operationsIdempotency.$inferSelect;
export type OperationsAuditEvent = typeof operationsAuditEvents.$inferSelect;
export type OperationsOutboxEvent = typeof operationsOutbox.$inferSelect;
