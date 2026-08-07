import { boolean, bigint, numeric, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";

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
});
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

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
  status: varchar("status", { length: 32, enum: ["active", "maintenance", "idle", "retired"] }).default("active").notNull(),
  year: integer("year"),
  mileage: integer("mileage").default(0),
  fuelType: varchar("fueltype", { length: 32, enum: ["diesel", "petrol", "electric"] }).default("diesel").notNull(),
  createdAt: timestamp("createdat").defaultNow().notNull(),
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
});
export type Employee = typeof employees.$inferSelect;

// ── Customers ──
export const customers = pgTable("customers", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 320 }),
  city: varchar("city", { length: 50 }),
  type: varchar("type", { length: 32, enum: ["individual", "company"] }).default("company").notNull(),
  totalOrders: integer("totalorders").default(0),
  createdAt: timestamp("createdat").defaultNow().notNull(),
});
export type Customer = typeof customers.$inferSelect;

// ── Shipments ──
export const shipments = pgTable("shipments", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  trackingNumber: varchar("trackingnumber", { length: 30 }).notNull().unique(),
  customerId: integer("customerid"),
  vehicleId: integer("vehicleid"),
  driverId: integer("driverid"),
  origin: varchar("origin", { length: 100 }),
  destination: varchar("destination", { length: 100 }),
  status: varchar("status", { length: 32, enum: ["pending", "in_transit", "delivered", "cancelled", "returned"] }).default("pending").notNull(),
  weight: numeric("weight", { precision: 8, scale: 2 }),
  value: numeric("value", { precision: 12, scale: 2 }),
  notes: text("notes"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  deliveredAt: timestamp("deliveredat"),
});
export type Shipment = typeof shipments.$inferSelect;

// ── Trips ──
export const trips = pgTable("trips", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  vehicleId: integer("vehicleid"),
  driverId: integer("driverid"),
  origin: varchar("origin", { length: 100 }),
  destination: varchar("destination", { length: 100 }),
  status: varchar("status", { length: 32, enum: ["planned", "active", "completed", "cancelled"] }).default("planned").notNull(),
  distanceKm: numeric("distancekm", { precision: 8, scale: 2 }),
  fuelCost: numeric("fuelcost", { precision: 10, scale: 2 }),
  startedAt: timestamp("startedat"),
  completedAt: timestamp("completedat"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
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
  contractId: varchar("contractid", { length: 128 }).notNull().unique(),
  provider: varchar("provider", { length: 64 }).notNull(),
  consumer: varchar("consumer", { length: 64 }).notNull(),
  version: varchar("version", { length: 16 }).notNull().default("1.0.0"),
  schemaPath: varchar("schemapath", { length: 512 }),
  status: varchar("status", { length: 32, enum: ["ACTIVE", "DEPRECATED", "DRAFT", "BROKEN"] }).default("DRAFT").notNull(),
  lastValidatedAt: timestamp("lastvalidatedat"),
  validationErrors: jsonb("validationerrors"),
  createdAt: timestamp("createdat").defaultNow().notNull(),
  updatedAt: timestamp("updatedat").defaultNow().notNull(),
});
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
  tenantId: integer("tenantid").notNull().default(1),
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
  sourceId: varchar('source_id', { length: 128 }).notNull().unique(),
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
});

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
