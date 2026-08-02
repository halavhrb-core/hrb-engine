import { boolean, decimal, int, json, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

// ── Users (auth) ──
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ── Vehicles ──
export const vehicles = mysqlTable("vehicles", {
  id: int("id").autoincrement().primaryKey(),
  plateNumber: varchar("plateNumber", { length: 20 }).notNull().unique(),
  model: varchar("model", { length: 100 }),
  type: mysqlEnum("type", ["truck", "van", "pickup", "trailer"]).default("truck").notNull(),
  status: mysqlEnum("status", ["active", "maintenance", "idle", "retired"]).default("active").notNull(),
  year: int("year"),
  mileage: int("mileage").default(0),
  fuelType: mysqlEnum("fuelType", ["diesel", "petrol", "electric"]).default("diesel").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Vehicle = typeof vehicles.$inferSelect;

// ── Employees / Drivers ──
export const employees = mysqlTable("employees", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  role: mysqlEnum("role", ["driver", "warehouse", "admin", "accountant"]).default("driver").notNull(),
  status: mysqlEnum("status", ["active", "leave", "terminated"]).default("active").notNull(),
  salary: decimal("salary", { precision: 10, scale: 2 }),
  vehicleId: int("vehicleId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Employee = typeof employees.$inferSelect;

// ── Customers ──
export const customers = mysqlTable("customers", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 320 }),
  city: varchar("city", { length: 50 }),
  type: mysqlEnum("type", ["individual", "company"]).default("company").notNull(),
  totalOrders: int("totalOrders").default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Customer = typeof customers.$inferSelect;

// ── Shipments ──
export const shipments = mysqlTable("shipments", {
  id: int("id").autoincrement().primaryKey(),
  trackingNumber: varchar("trackingNumber", { length: 30 }).notNull().unique(),
  customerId: int("customerId"),
  vehicleId: int("vehicleId"),
  driverId: int("driverId"),
  origin: varchar("origin", { length: 100 }),
  destination: varchar("destination", { length: 100 }),
  status: mysqlEnum("status", ["pending", "in_transit", "delivered", "cancelled", "returned"]).default("pending").notNull(),
  weight: decimal("weight", { precision: 8, scale: 2 }),
  value: decimal("value", { precision: 12, scale: 2 }),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  deliveredAt: timestamp("deliveredAt"),
});
export type Shipment = typeof shipments.$inferSelect;

// ── Trips ──
export const trips = mysqlTable("trips", {
  id: int("id").autoincrement().primaryKey(),
  vehicleId: int("vehicleId"),
  driverId: int("driverId"),
  origin: varchar("origin", { length: 100 }),
  destination: varchar("destination", { length: 100 }),
  status: mysqlEnum("status", ["planned", "active", "completed", "cancelled"]).default("planned").notNull(),
  distanceKm: decimal("distanceKm", { precision: 8, scale: 2 }),
  fuelCost: decimal("fuelCost", { precision: 10, scale: 2 }),
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Trip = typeof trips.$inferSelect;

// ── Invoices ──
export const invoices = mysqlTable("invoices", {
  id: int("id").autoincrement().primaryKey(),
  invoiceNumber: varchar("invoiceNumber", { length: 30 }).notNull().unique(),
  customerId: int("customerId"),
  shipmentId: int("shipmentId"),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  tax: decimal("tax", { precision: 10, scale: 2 }).default("0"),
  status: mysqlEnum("status", ["draft", "sent", "paid", "overdue", "cancelled"]).default("draft").notNull(),
  dueDate: timestamp("dueDate"),
  paidAt: timestamp("paidAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Invoice = typeof invoices.$inferSelect;

// ── Spare Parts ──
export const spareParts = mysqlTable("spareParts", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  partNumber: varchar("partNumber", { length: 30 }),
  category: varchar("category", { length: 50 }),
  quantity: int("quantity").default(0),
  unitPrice: decimal("unitPrice", { precision: 10, scale: 2 }),
  minStock: int("minStock").default(5),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type SparePart = typeof spareParts.$inferSelect;

// ── Dead Letter Queue — BND-36 ──
export const deadLetterQueue = mysqlTable("dead_letter_queue", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: varchar("tenantId", { length: 64 }).notNull().default("default"),
  messageId: varchar("messageId", { length: 128 }).notNull().unique(),
  queue: varchar("queue", { length: 128 }).notNull(),
  payload: json("payload"),
  errorMessage: text("errorMessage"),
  errorCode: varchar("errorCode", { length: 64 }),
  attemptCount: int("attemptCount").default(0).notNull(),
  maxAttempts: int("maxAttempts").default(3).notNull(),
  status: mysqlEnum("status", ["pending", "retrying", "resolved", "abandoned"]).default("pending").notNull(),
  resolvedBy: varchar("resolvedBy", { length: 64 }),
  resolvedAt: timestamp("resolvedAt"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type DeadLetterMessage = typeof deadLetterQueue.$inferSelect;
export type InsertDeadLetterMessage = typeof deadLetterQueue.$inferInsert;

// ── ILM Events — BND-37 ──
export const ilmEvents = mysqlTable("ilm_events", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: varchar("tenantId", { length: 64 }).notNull().default("default"),
  eventType: varchar("eventType", { length: 128 }).notNull(),
  entityType: varchar("entityType", { length: 64 }).notNull(),
  entityId: varchar("entityId", { length: 128 }).notNull(),
  fromState: varchar("fromState", { length: 64 }),
  toState: varchar("toState", { length: 64 }).notNull(),
  triggeredBy: varchar("triggeredBy", { length: 64 }).notNull(),
  metadata: json("metadata"),
  retentionDays: int("retentionDays").default(2555).notNull(),
  expiresAt: timestamp("expiresAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type IlmEvent = typeof ilmEvents.$inferSelect;
export type InsertIlmEvent = typeof ilmEvents.$inferInsert;

// ── Sensitive Data Audit — BND-35 ──
export const sensitiveDataAudit = mysqlTable("sensitive_data_audit", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: varchar("tenantId", { length: 64 }).notNull().default("default"),
  fieldPath: varchar("fieldPath", { length: 256 }).notNull(),
  classification: mysqlEnum("classification", ["PII", "FINANCIAL", "HEALTH", "LEGAL", "CONFIDENTIAL"]).notNull(),
  accessedBy: varchar("accessedBy", { length: 64 }).notNull(),
  accessType: mysqlEnum("accessType", ["READ", "WRITE", "DELETE", "EXPORT"]).notNull(),
  ipAddress: varchar("ipAddress", { length: 45 }),
  purpose: text("purpose"),
  encryptionAlgo: varchar("encryptionAlgo", { length: 32 }).default("AES-256-GCM"),
  masked: boolean("masked").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type SensitiveDataAuditRecord = typeof sensitiveDataAudit.$inferSelect;
export type InsertSensitiveDataAuditRecord = typeof sensitiveDataAudit.$inferInsert;

// ── System Contracts — BND-32 ──
export const systemContracts = mysqlTable("system_contracts", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: varchar("tenantId", { length: 64 }).notNull().default("default"),
  contractId: varchar("contractId", { length: 128 }).notNull().unique(),
  provider: varchar("provider", { length: 64 }).notNull(),
  consumer: varchar("consumer", { length: 64 }).notNull(),
  version: varchar("version", { length: 16 }).notNull().default("1.0.0"),
  schemaPath: varchar("schemaPath", { length: 512 }),
  status: mysqlEnum("status", ["ACTIVE", "DEPRECATED", "DRAFT", "BROKEN"]).default("DRAFT").notNull(),
  lastValidatedAt: timestamp("lastValidatedAt"),
  validationErrors: json("validationErrors"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type SystemContract = typeof systemContracts.$inferSelect;
export type InsertSystemContract = typeof systemContracts.$inferInsert;

// ── Drivers ──
export const drivers = mysqlTable("drivers", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull().default(1),
  name: varchar("name", { length: 255 }).notNull(),
  nationalId: varchar("nationalId", { length: 20 }),
  phone: varchar("phone", { length: 20 }).notNull(),
  email: varchar("email", { length: 255 }),
  licenseType: varchar("licenseType", { length: 50 }),
  licenseNumber: varchar("licenseNumber", { length: 50 }),
  status: mysqlEnum("driverStatus", ["available", "on_trip", "off_duty", "suspended"]).default("available").notNull(),
  assignedVehicleId: int("assignedVehicleId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Driver = typeof drivers.$inferSelect;
export type InsertDriver = typeof drivers.$inferInsert;
