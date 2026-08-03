import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, boolean, json, double } from "drizzle-orm/mysql-core";
import { decimal, bigint } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin", "operations_manager", "readonly_manager"]).default("user").notNull(),
  tenantId: varchar("tenantId", { length: 64 }).default("default"),
  status: mysqlEnum("status", ["active", "disabled", "suspended"]).default("active").notNull(),
  passwordHash: text("passwordHash"),
  mfaEnabled: boolean("mfaEnabled").default(false),
  oauthProvider: varchar("oauthProvider", { length: 32 }),
  oauthProviderId: varchar("oauthProviderId", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** Sessions — active login sessions per user/device */
export const sessions = mysqlTable("sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  refreshToken: varchar("refreshToken", { length: 512 }).notNull().unique(),
  refreshTokenHash: varchar("refreshTokenHash", { length: 128 }).notNull(),
  deviceInfo: text("deviceInfo"),
  ipAddress: varchar("ipAddress", { length: 45 }),
  expiresAt: timestamp("expiresAt").notNull(),
  revoked: boolean("revoked").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Session = typeof sessions.$inferSelect;
export type InsertSession = typeof sessions.$inferInsert;

/** OTP codes — hashed, with expiry and attempt tracking */
export const otpCodes = mysqlTable("otp_codes", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  codeHash: varchar("codeHash", { length: 128 }).notNull(),
  purpose: mysqlEnum("purpose", ["login", "password_reset", "email_verify"]).default("login").notNull(),
  attempts: int("attempts").default(0).notNull(),
  maxAttempts: int("maxAttempts").default(5).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  used: boolean("used").default(false).notNull(),
  ipAddress: varchar("ipAddress", { length: 45 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type OtpCode = typeof otpCodes.$inferSelect;
export type InsertOtpCode = typeof otpCodes.$inferInsert;

/** Audit log — every auth event recorded */
export type InsertAuditLog = typeof auditLogs.$inferInsert;

/** RBAC role permissions */
export const rolePermissions = mysqlTable("role_permissions", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: varchar("tenantId", { length: 64 }).default("default").notNull(),
  roleName: varchar("roleName", { length: 64 }).notNull(),
  permissions: json("permissions").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type RolePermission = typeof rolePermissions.$inferSelect;
export type InsertRolePermission = typeof rolePermissions.$inferInsert;

// ═══════════════════════════════════════════════════════════════
// BUSINESS TABLES — ported from hrb-v56 FastAPI models
// ═══════════════════════════════════════════════════════════════

/** Tenants — multi-tenant isolation */
export type InsertTenant = typeof tenants.$inferInsert;

/** Locations — branches, warehouses, factories, farms, stores */
export const locations = mysqlTable("locations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  type: mysqlEnum("type", ["branch", "warehouse", "factory", "farm", "store", "checkpoint"]).notNull(),
  code: varchar("code", { length: 64 }),
  city: varchar("city", { length: 100 }),
  address: text("address"),
  lat: double("lat"),
  lng: double("lng"),
  radius: int("radius"),
  capacity: varchar("capacity", { length: 100 }),
  managerId: int("managerId"),
  status: mysqlEnum("status", ["active", "inactive", "archived"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Location = typeof locations.$inferSelect;
export type InsertLocation = typeof locations.$inferInsert;

/** Customers — B2B clients */
export const customers = mysqlTable("customers", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  commercialRegNo: varchar("commercialRegNo", { length: 20 }),
  vatNumber: varchar("vatNumber", { length: 20 }),
  contactName: varchar("contactName", { length: 255 }),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 320 }),
  city: varchar("city", { length: 100 }),
  address: text("address"),
  creditLimit: double("creditLimit"),
  paymentTermsDays: int("paymentTermsDays").default(30),
  status: mysqlEnum("status", ["active", "inactive", "blocked"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Customer = typeof customers.$inferSelect;
export type InsertCustomer = typeof customers.$inferInsert;

/** Vehicles — fleet management */
export const vehicles = mysqlTable("vehicles", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  plateNumber: varchar("plateNumber", { length: 20 }).notNull(),
  plateType: varchar("plateType", { length: 20 }),
  vehicleType: varchar("vehicleType", { length: 50 }).notNull(),
  make: varchar("make", { length: 50 }),
  model: varchar("model", { length: 50 }),
  year: int("year"),
  color: varchar("color", { length: 30 }),
  vin: varchar("vin", { length: 50 }),
  registrationExpiry: timestamp("registrationExpiry"),
  insuranceExpiry: timestamp("insuranceExpiry"),
  inspectionExpiry: timestamp("inspectionExpiry"),
  status: mysqlEnum("status", ["active", "maintenance", "inactive", "decommissioned"]).default("active").notNull(),
  currentLat: double("currentLat"),
  currentLng: double("currentLng"),
  lastLocationUpdate: timestamp("lastLocationUpdate"),
  odometerKm: double("odometerKm").default(0),
  fuelType: varchar("fuelType", { length: 20 }),
  tankCapacityLiters: double("tankCapacityLiters"),
  maxPayloadKg: double("maxPayloadKg"),
  isOwned: boolean("isOwned").default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Vehicle = typeof vehicles.$inferSelect;
export type InsertVehicle = typeof vehicles.$inferInsert;

/** Drivers */
export const drivers = mysqlTable("drivers", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  nationalId: varchar("nationalId", { length: 20 }),
  phone: varchar("phone", { length: 20 }).notNull(),
  email: varchar("email", { length: 255 }),
  licenseType: varchar("licenseType", { length: 50 }),
  licenseNumber: varchar("licenseNumber", { length: 50 }),
  licenseExpiry: timestamp("licenseExpiry"),
  status: mysqlEnum("status", ["available", "on_trip", "off_duty", "suspended"]).default("available").notNull(),
  currentLat: double("currentLat"),
  currentLng: double("currentLng"),
  rating: double("rating").default(5.0),
  totalTrips: int("totalTrips").default(0),
  totalDistanceKm: double("totalDistanceKm").default(0),
  assignedVehicleId: int("assignedVehicleId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Driver = typeof drivers.$inferSelect;
export type InsertDriver = typeof drivers.$inferInsert;

/** Transport Requests */
export const transportRequests = mysqlTable("transport_requests", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  customerId: int("customerId").notNull(),
  requestNumber: varchar("requestNumber", { length: 50 }).notNull().unique(),
  originCity: varchar("originCity", { length: 100 }).notNull(),
  originAddress: text("originAddress"),
  originLat: double("originLat"),
  originLng: double("originLng"),
  destinationCity: varchar("destinationCity", { length: 100 }).notNull(),
  destinationAddress: text("destinationAddress"),
  destinationLat: double("destinationLat"),
  destinationLng: double("destinationLng"),
  cargoType: varchar("cargoType", { length: 100 }),
  cargoDescription: text("cargoDescription"),
  weightKg: double("weightKg"),
  volumeCbm: double("volumeCbm"),
  requiredVehicleType: varchar("requiredVehicleType", { length: 50 }),
  pickupDate: timestamp("pickupDate"),
  deliveryDate: timestamp("deliveryDate"),
  specialInstructions: text("specialInstructions"),
  status: mysqlEnum("status", ["pending", "quoted", "approved", "assigned", "cancelled"]).default("pending").notNull(),
  quotedPrice: double("quotedPrice"),
  isInsured: boolean("isInsured").default(true),
  insuranceValue: double("insuranceValue").default(1000000),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type TransportRequest = typeof transportRequests.$inferSelect;
export type InsertTransportRequest = typeof transportRequests.$inferInsert;

/** Shipments — core logistics entity */
export const shipments = mysqlTable("shipments", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  requestId: int("requestId"),
  customerId: int("customerId").notNull(),
  shipmentNumber: varchar("shipmentNumber", { length: 50 }).notNull().unique(),
  status: mysqlEnum("status", ["draft", "pending_approval", "approved", "assigned", "in_transit", "delivered", "pod_confirmed", "invoiced", "closed", "cancelled"]).default("draft").notNull(),
  originCity: varchar("originCity", { length: 100 }),
  originAddress: text("originAddress"),
  originLat: double("originLat"),
  originLng: double("originLng"),
  destinationCity: varchar("destinationCity", { length: 100 }),
  destinationAddress: text("destinationAddress"),
  destinationLat: double("destinationLat"),
  destinationLng: double("destinationLng"),
  cargoType: varchar("cargoType", { length: 100 }),
  cargoDescription: text("cargoDescription"),
  weightKg: double("weightKg"),
  piecesCount: int("piecesCount"),
  declaredValue: double("declaredValue"),
  insuranceActive: boolean("insuranceActive").default(true),
  insurancePolicyRef: varchar("insurancePolicyRef", { length: 100 }),
  pickupOtp: varchar("pickupOtp", { length: 6 }),
  deliveryOtp: varchar("deliveryOtp", { length: 6 }),
  pickupConfirmedAt: timestamp("pickupConfirmedAt"),
  deliveryConfirmedAt: timestamp("deliveryConfirmedAt"),
  deliverySignatureUrl: varchar("deliverySignatureUrl", { length: 500 }),
  deliveryPhotoUrl: varchar("deliveryPhotoUrl", { length: 500 }),
  price: double("price"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Shipment = typeof shipments.$inferSelect;
export type InsertShipment = typeof shipments.$inferInsert;

/** Trips — vehicle journeys */
export const trips = mysqlTable("trips", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  vehicleId: int("vehicleId").notNull(),
  driverId: int("driverId").notNull(),
  tripNumber: varchar("tripNumber", { length: 50 }).notNull().unique(),
  status: mysqlEnum("status", ["planned", "in_progress", "completed", "cancelled"]).default("planned").notNull(),
  originName: varchar("originName", { length: 255 }),
  originLat: double("originLat"),
  originLng: double("originLng"),
  destinationName: varchar("destinationName", { length: 255 }),
  destinationLat: double("destinationLat"),
  destinationLng: double("destinationLng"),
  plannedStart: timestamp("plannedStart"),
  actualStart: timestamp("actualStart"),
  plannedEnd: timestamp("plannedEnd"),
  actualEnd: timestamp("actualEnd"),
  distanceKm: double("distanceKm"),
  fuelConsumedLiters: double("fuelConsumedLiters"),
  routePolyline: text("routePolyline"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Trip = typeof trips.$inferSelect;
export type InsertTrip = typeof trips.$inferInsert;

/** Trip Tracking — GPS breadcrumbs */
export const tripTracking = mysqlTable("trip_tracking", {
  id: int("id").autoincrement().primaryKey(),
  tripId: int("tripId").notNull(),
  lat: double("lat").notNull(),
  lng: double("lng").notNull(),
  speedKmh: double("speedKmh"),
  heading: double("heading"),
  altitude: double("altitude"),
  accuracy: double("accuracy"),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});
export type TripTrack = typeof tripTracking.$inferSelect;
export type InsertTripTrack = typeof tripTracking.$inferInsert;

/** Incidents */
export const incidents = mysqlTable("incidents", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  tripId: int("tripId"),
  shipmentId: int("shipmentId"),
  vehicleId: int("vehicleId"),
  driverId: int("driverId"),
  incidentNumber: varchar("incidentNumber", { length: 50 }).notNull().unique(),
  incidentType: varchar("incidentType", { length: 50 }).notNull(),
  severity: mysqlEnum("severity", ["low", "medium", "high", "critical"]).default("medium").notNull(),
  description: text("description"),
  locationLat: double("locationLat"),
  locationLng: double("locationLng"),
  locationAddress: text("locationAddress"),
  occurredAt: timestamp("occurredAt").notNull(),
  reportedAt: timestamp("reportedAt").defaultNow().notNull(),
  resolvedAt: timestamp("resolvedAt"),
  resolutionNotes: text("resolutionNotes"),
  insuranceClaimRef: varchar("insuranceClaimRef", { length: 100 }),
  photos: json("photos"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Incident = typeof incidents.$inferSelect;
export type InsertIncident = typeof incidents.$inferInsert;

/** Expenses */
export const expenses = mysqlTable("expenses", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  tripId: int("tripId"),
  vehicleId: int("vehicleId"),
  driverId: int("driverId"),
  expenseType: varchar("expenseType", { length: 50 }).notNull(),
  amount: double("amount").notNull(),
  currency: varchar("currency", { length: 3 }).default("SAR"),
  description: text("description"),
  receiptUrl: varchar("receiptUrl", { length: 500 }),
  approved: boolean("approved").default(false),
  approvedBy: int("approvedBy"),
  expenseDate: timestamp("expenseDate").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Expense = typeof expenses.$inferSelect;
export type InsertExpense = typeof expenses.$inferInsert;

/** Invoices */
export const invoices = mysqlTable("invoices", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  customerId: int("customerId").notNull(),
  shipmentId: int("shipmentId"),
  invoiceNumber: varchar("invoiceNumber", { length: 50 }).notNull().unique(),
  status: mysqlEnum("status", ["draft", "sent", "paid", "overdue", "cancelled"]).default("draft").notNull(),
  subtotal: double("subtotal").notNull(),
  vatRate: double("vatRate").default(0.15),
  vatAmount: double("vatAmount"),
  total: double("total").notNull(),
  currency: varchar("currency", { length: 3 }).default("SAR"),
  issueDate: timestamp("issueDate").defaultNow().notNull(),
  dueDate: timestamp("dueDate"),
  paidAt: timestamp("paidAt"),
  notes: text("notes"),
  zatcaUuid: varchar("zatcaUuid", { length: 100 }),
  zatcaHash: varchar("zatcaHash", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Invoice = typeof invoices.$inferSelect;
export type InsertInvoice = typeof invoices.$inferInsert;

/** Devices — GPS trackers, sensors, cameras */
export const devices = mysqlTable("devices", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  deviceType: mysqlEnum("deviceType", ["gps_tracker", "temperature_sensor", "humidity_sensor", "camera", "dashcam"]).notNull(),
  serialNumber: varchar("serialNumber", { length: 100 }).notNull(),
  name: varchar("name", { length: 255 }),
  simNumber: varchar("simNumber", { length: 30 }),
  assignedToType: mysqlEnum("assignedToType", ["vehicle", "warehouse", "shipment"]),
  assignedToId: int("assignedToId"),
  ipAddress: varchar("ipAddress", { length: 45 }),
  rtspUrl: varchar("rtspUrl", { length: 500 }),
  status: mysqlEnum("status", ["active", "inactive", "maintenance"]).default("active").notNull(),
  lastPing: timestamp("lastPing"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Device = typeof devices.$inferSelect;
export type InsertDevice = typeof devices.$inferInsert;

/** Notifications */
export const notifications = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  userId: int("userId"),
  title: varchar("title", { length: 255 }).notNull(),
  body: text("body"),
  notificationType: varchar("notificationType", { length: 50 }),
  entityType: varchar("entityType", { length: 50 }),
  entityId: int("entityId"),
  isRead: boolean("isRead").default(false),
  channel: mysqlEnum("channel", ["in_app", "email", "sms", "push"]).default("in_app").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Notification = typeof notifications.$inferSelect;
export type InsertNotification = typeof notifications.$inferInsert;

/** Documents — file attachments */
export const documents = mysqlTable("documents", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  entityType: varchar("entityType", { length: 50 }),
  entityId: int("entityId"),
  fileName: varchar("fileName", { length: 255 }).notNull(),
  fileType: varchar("fileType", { length: 50 }),
  fileSize: int("fileSize"),
  storagePath: varchar("storagePath", { length: 500 }).notNull(),
  uploadedBy: int("uploadedBy"),
  description: text("description"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Document = typeof documents.$inferSelect;
export type InsertDocument = typeof documents.$inferInsert;

/** Integrations — external service connections */
export const integrations = mysqlTable("integrations", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  serviceName: varchar("serviceName", { length: 100 }).notNull(),
  serviceType: mysqlEnum("serviceType", ["gps", "sms", "email", "payment", "government", "insurance", "maps", "whatsapp", "erp", "zatca"]).notNull(),
  status: mysqlEnum("status", ["connected", "disconnected", "error", "pending"]).default("disconnected").notNull(),
  config: json("config"),
  lastSyncAt: timestamp("lastSyncAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Integration = typeof integrations.$inferSelect;
export type InsertIntegration = typeof integrations.$inferInsert;

/** Dead Letter Queue — BND-36: رسائل فاشلة تنتظر إعادة المعالجة */
export const deadLetterQueue = mysqlTable("dead_letter_queue", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: varchar("tenantId", { length: 64 }).notNull().default("default"),
  messageId: varchar("messageId", { length: 128 }).notNull().unique(),
  queue: varchar("queue", { length: 128 }).notNull(),
  payload: json("payload").notNull(),
  errorMessage: text("errorMessage"),
  errorCode: varchar("errorCode", { length: 64 }),
  attemptCount: int("attemptCount").default(0).notNull(),
  maxAttempts: int("maxAttempts").default(3).notNull(),
  status: mysqlEnum("status", ["pending", "retrying", "resolved", "abandoned"]).default("pending").notNull(),
  resolvedBy: varchar("resolvedBy", { length: 64 }),
  resolvedAt: timestamp("resolvedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type DeadLetterMessage = typeof deadLetterQueue.$inferSelect;
export type InsertDeadLetterMessage = typeof deadLetterQueue.$inferInsert;

/** ILM Events — BND-37: أحداث دورة حياة المؤسسة */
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

/** Sensitive Data Audit — BND-35: سجل الوصول للبيانات الحساسة */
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

/** System Contracts — BND-32: عقود الخدمات بين السياقات */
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

// ── Accounting Tables (from Manus) ──
export const accounts = mysqlTable('accounts', {
  id: int('id').primaryKey().autoincrement(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull().default('default'),
  code: varchar('code', { length: 20 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  type: varchar('type', { length: 30 }).notNull(), // asset|liability|equity|revenue|expense
  category: varchar('category', { length: 60 }), // مصروفات مخزون|مصاريف إدارية|إيرادات|...
  parentId: int('parent_id'),
  balance: decimal('balance', { precision: 15, scale: 2 }).notNull().default('0'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── Accounting: Journal Entries ──
export const journalEntries = mysqlTable('journal_entries', {
  id: int('id').primaryKey().autoincrement(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull().default('default'),
  entryNumber: varchar('entry_number', { length: 30 }).notNull(),
  date: varchar('date', { length: 12 }).notNull(), // YYYY-MM-DD
  description: text('description').notNull(),
  reference: varchar('reference', { length: 60 }),
  type: varchar('type', { length: 30 }).notNull().default('manual'), // manual|auto|expense|inventory
  status: varchar('status', { length: 20 }).notNull().default('draft'), // draft|posted|reversed
  totalDebit: decimal('total_debit', { precision: 15, scale: 2 }).notNull().default('0'),
  totalCredit: decimal('total_credit', { precision: 15, scale: 2 }).notNull().default('0'),
  createdBy: varchar('created_by', { length: 64 }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
  postedAt: bigint('posted_at', { mode: 'number' }),
});

// ── Accounting: Journal Lines (double-entry) ──
export const journalLines = mysqlTable('journal_lines', {
  id: int('id').primaryKey().autoincrement(),
  entryId: int('entry_id').notNull(),
  accountId: int('account_id').notNull(),
  accountCode: varchar('account_code', { length: 20 }).notNull(),
  accountName: varchar('account_name', { length: 120 }).notNull(),
  debit: decimal('debit', { precision: 15, scale: 2 }).notNull().default('0'),
  credit: decimal('credit', { precision: 15, scale: 2 }).notNull().default('0'),
  description: varchar('description', { length: 255 }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull().$defaultFn(() => Date.now()),
});

// ── Accounting: Expense Categories ──
export const expenseCategories = mysqlTable('expense_categories', {
  id: int('id').primaryKey().autoincrement(),
  tenantId: varchar('tenant_id', { length: 64 }).notNull().default('default'),
  name: varchar('name', { length: 80 }).notNull(),
  type: varchar('type', { length: 30 }).notNull(), // inventory|admin|operational|other
  accountCode: varchar('account_code', { length: 20 }),
  isActive: boolean('is_active').notNull().default(true),
});

// ── Accounting: Expenses ──

// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// FOUNDATION TABLES — من hrb-backend + FOUNDATION_TABLE_MAP
// ═══════════════════════════════════════════════════════════════

/** Organizations — المؤسسات */
export const organizations = mysqlTable('organizations', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  type: mysqlEnum('type', ['holding', 'subsidiary', 'branch', 'partner']).default('subsidiary').notNull(),
  commercialRegNo: varchar('commercial_reg_no', { length: 30 }),
  vatNumber: varchar('vat_number', { length: 20 }),
  city: varchar('city', { length: 100 }),
  status: mysqlEnum('status', ['active', 'suspended', 'archived']).default('active').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});
export type Organization = typeof organizations.$inferSelect;

/** Approvals — سير عمل الموافقات */
export const approvals = mysqlTable('approvals', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  entityId: int('entity_id').notNull(),
  requestedBy: int('requested_by').notNull(),
  approvedBy: int('approved_by'),
  status: mysqlEnum('status', ['pending', 'approved', 'rejected', 'escalated']).default('pending').notNull(),
  notes: text('notes'),
  requestedAt: timestamp('requested_at').defaultNow().notNull(),
  decidedAt: timestamp('decided_at'),
});
export type Approval = typeof approvals.$inferSelect;

/** Risk Assessments — تقييم المخاطر */
export const riskAssessments = mysqlTable('risk_assessments', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  entityId: int('entity_id').notNull(),
  riskScore: double('risk_score').notNull().default(0),
  riskLevel: mysqlEnum('risk_level', ['low', 'medium', 'high', 'critical']).default('low').notNull(),
  factors: json('factors'),
  mitigations: json('mitigations'),
  assessedAt: timestamp('assessed_at').defaultNow().notNull(),
  assessedBy: varchar('assessed_by', { length: 64 }).default('ai').notNull(),
});
export type RiskAssessment = typeof riskAssessments.$inferSelect;

/** Insurance Claims — مطالبات التأمين */
export const insuranceClaims = mysqlTable('insurance_claims', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  shipmentId: int('shipment_id'),
  claimNumber: varchar('claim_number', { length: 50 }).notNull().unique(),
  policyRef: varchar('policy_ref', { length: 100 }),
  claimType: mysqlEnum('claim_type', ['damage', 'loss', 'theft', 'delay', 'other']).default('other').notNull(),
  claimedAmount: double('claimed_amount').notNull(),
  approvedAmount: double('approved_amount'),
  status: mysqlEnum('status', ['draft', 'submitted', 'under_review', 'approved', 'rejected', 'paid']).default('draft').notNull(),
  incidentDate: timestamp('incident_date'),
  description: text('description'),
  evidenceUrls: json('evidence_urls'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});
export type InsuranceClaim = typeof insuranceClaims.$inferSelect;

// ═══════════════════════════════════════════════════════════════
// HRB-BACKEND MIGRATION — جداول مرحّلة من Python FastAPI
// ═══════════════════════════════════════════════════════════════

/** Tenants — المستأجرون (Multi-tenant core) */
export const tenants = mysqlTable('tenants', {
  id: int('id').autoincrement().primaryKey(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  plan: mysqlEnum('plan', ['free', 'starter', 'pro', 'enterprise']).default('free').notNull(),
  status: mysqlEnum('status', ['active', 'suspended', 'archived']).default('active').notNull(),
  commercialRegNo: varchar('commercial_reg_no', { length: 30 }),
  vatNumber: varchar('vat_number', { length: 20 }),
  settings: json('settings'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});
export type Tenant = typeof tenants.$inferSelect;

/** Branches — الفروع */
export const branches = mysqlTable('branches', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  organizationId: int('organization_id'),
  name: varchar('name', { length: 255 }).notNull(),
  city: varchar('city', { length: 100 }),
  address: text('address'),
  phone: varchar('phone', { length: 20 }),
  status: mysqlEnum('status', ['active', 'suspended', 'archived']).default('active').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});
export type Branch = typeof branches.$inferSelect;

/** Roles — الأدوار (RBAC) */
export const roles = mysqlTable('roles', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  name: varchar('name', { length: 64 }).notNull(),
  description: text('description'),
  permissions: json('permissions'),
  isSystem: boolean('is_system').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
export type Role = typeof roles.$inferSelect;

/** User Roles — ربط المستخدمين بالأدوار */
export const userRoles = mysqlTable('user_roles', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  userId: int('user_id').notNull(),
  roleId: int('role_id').notNull(),
  grantedBy: int('granted_by'),
  grantedAt: timestamp('granted_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at'),
});
export type UserRole = typeof userRoles.$inferSelect;

/** Document Extractions — نتائج استخراج البيانات من المستندات */
export const documentExtractions = mysqlTable('document_extractions', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  documentId: int('document_id').notNull(),
  extractionType: mysqlEnum('extraction_type', ['invoice', 'contract', 'receipt', 'id_card', 'other']).default('other').notNull(),
  rawData: json('raw_data'),
  structuredData: json('structured_data'),
  confidenceScore: double('confidence_score'),
  riskLevel: mysqlEnum('risk_level', ['low', 'medium', 'high', 'critical']).default('low').notNull(),
  requiresReview: boolean('requires_review').default(false).notNull(),
  reviewedBy: int('reviewed_by'),
  reviewedAt: timestamp('reviewed_at'),
  status: mysqlEnum('status', ['pending', 'processing', 'completed', 'failed', 'reviewed']).default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
export type DocumentExtraction = typeof documentExtractions.$inferSelect;

/** Review Cases — حالات المراجعة */
export const reviewCases = mysqlTable('review_cases', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  caseNumber: varchar('case_number', { length: 50 }).notNull().unique(),
  caseType: mysqlEnum('case_type', ['audit', 'compliance', 'fraud', 'reconciliation', 'other']).default('audit').notNull(),
  entityType: varchar('entity_type', { length: 64 }),
  entityId: int('entity_id'),
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  priority: mysqlEnum('priority', ['low', 'medium', 'high', 'critical']).default('medium').notNull(),
  status: mysqlEnum('status', ['open', 'in_progress', 'pending_info', 'resolved', 'closed']).default('open').notNull(),
  assignedTo: int('assigned_to'),
  resolvedBy: int('resolved_by'),
  resolvedAt: timestamp('resolved_at'),
  dueDate: timestamp('due_date'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});
export type ReviewCase = typeof reviewCases.$inferSelect;

/** Audit Logs — سجل التدقيق الغير قابل للحذف */
export const auditLogs = mysqlTable('audit_logs', {
  id: int('id').autoincrement().primaryKey(),
  // Keep audit tenant identifiers aligned with authenticated user identities.
  tenantId: varchar('tenantId', { length: 64 }).default('default'),
  userId: int('user_id'),
  action: varchar('action', { length: 128 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  entityId: int('entity_id'),
  oldValue: json('old_value'),
  newValue: json('new_value'),
  ipAddress: varchar('ip_address', { length: 45 }),
  userAgent: text('userAgent'),
  metadata: json('metadata'),
  auditStatus: mysqlEnum('auditStatus', ['success', 'failure', 'blocked']).default('success').notNull(),
  deviceId: varchar('device_id', { length: 128 }),
  hashChain: varchar('hash_chain', { length: 64 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
export type AuditLog = typeof auditLogs.$inferSelect;

/** Pending Events — الوقائع المعلّقة (صوت/رسالة/ملاحظة) */
export const pendingEvents = mysqlTable('pending_events', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  eventType: mysqlEnum('event_type', ['voice', 'message', 'note', 'photo', 'manual']).default('manual').notNull(),
  sourceRef: varchar('source_ref', { length: 255 }),
  rawContent: text('raw_content'),
  transcribedText: text('transcribed_text'),
  extractedAmount: double('extracted_amount'),
  extractedParty: varchar('extracted_party', { length: 255 }),
  suggestedEntry: json('suggested_entry'),
  status: mysqlEnum('status', ['pending', 'needs_document', 'documented', 'posted', 'rejected']).default('pending').notNull(),
  documentId: int('document_id'),
  journalEntryId: int('journal_entry_id'),
  createdBy: int('created_by'),
  approvedBy: int('approved_by'),
  approvedAt: timestamp('approved_at'),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
});
export type PendingEvent = typeof pendingEvents.$inferSelect;

/** Reconciliation Items — بنود المطابقة البنكية */
export const reconciliationItems = mysqlTable('reconciliation_items', {
  id: int('id').autoincrement().primaryKey(),
  tenantId: int('tenant_id').notNull(),
  bankAccountRef: varchar('bank_account_ref', { length: 100 }).notNull(),
  bankBalance: double('bank_balance').notNull(),
  bookBalance: double('book_balance').notNull(),
  difference: double('difference').notNull(),
  currency: varchar('currency', { length: 3 }).default('SAR').notNull(),
  reconDate: timestamp('recon_date').notNull(),
  status: mysqlEnum('status', ['unmatched', 'explained', 'resolved']).default('unmatched').notNull(),
  explanation: text('explanation'),
  resolvedBy: int('resolved_by'),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
export type ReconciliationItem = typeof reconciliationItems.$inferSelect;

// ── محرك المطابقة ─────────────────────────────────────────────
export const marketZones = mysqlTable("market_zones", {
  id: int("id").primaryKey().autoincrement(),
  zoneCode: varchar("zone_code", { length: 32 }).notNull().unique(),
  labelAr: varchar("label_ar", { length: 100 }).notNull(),
  centerLat: decimal("center_lat", { precision: 10, scale: 7 }).notNull(),
  centerLng: decimal("center_lng", { precision: 10, scale: 7 }).notNull(),
  radiusKm: decimal("radius_km", { precision: 8, scale: 2 }).notNull(),
  zoneType: varchar("zone_type", { length: 32 }).notNull().default("urban"),
  region: varchar("region", { length: 64 }).notNull().default("riyadh"),
  createdAt: bigint("created_at", { mode: "number" }).notNull().$defaultFn(() => Date.now()),
});
export type MarketZoneRow = typeof marketZones.$inferSelect;

export const assetCapabilities = mysqlTable("asset_capabilities", {
  id: int("id").primaryKey().autoincrement(),
  assetId: varchar("asset_id", { length: 64 }).notNull(),
  capabilityCode: varchar("capability_code", { length: 64 }).notNull(),
});

export const matchRequests = mysqlTable("match_requests", {
  id: int("id").primaryKey().autoincrement(),
  requestId: varchar("request_id", { length: 64 }).notNull().unique(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  originLat: decimal("origin_lat", { precision: 10, scale: 7 }).notNull(),
  originLng: decimal("origin_lng", { precision: 10, scale: 7 }).notNull(),
  destLat: decimal("dest_lat", { precision: 10, scale: 7 }).notNull(),
  destLng: decimal("dest_lng", { precision: 10, scale: 7 }).notNull(),
  weightTon: decimal("weight_ton", { precision: 8, scale: 2 }).notNull(),
  volumeM3: decimal("volume_m3", { precision: 8, scale: 2 }),
  tempRequiredC: decimal("temp_required_c", { precision: 5, scale: 1 }),
  immediateDispatch: boolean("immediate_dispatch").notNull().default(true),
  maxSearchRadiusKm: decimal("max_search_radius_km", { precision: 8, scale: 2 }).notNull().default("150"),
  requiredCapabilities: text("required_capabilities").notNull().default("[]"),
  status: varchar("status", { length: 32 }).notNull().default("pending"),
  matchCount: int("match_count").notNull().default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull().$defaultFn(() => Date.now()),
});
export type MatchRequestRow = typeof matchRequests.$inferSelect;

export const matchResults = mysqlTable("match_results", {
  id: int("id").primaryKey().autoincrement(),
  requestId: varchar("request_id", { length: 64 }).notNull(),
  assetId: varchar("asset_id", { length: 64 }).notNull(),
  plateNo: varchar("plate_no", { length: 32 }).notNull(),
  ownerTenantId: varchar("owner_tenant_id", { length: 64 }).notNull(),
  distanceToPickupKm: decimal("distance_to_pickup_km", { precision: 8, scale: 2 }).notNull(),
  tripDistanceKm: decimal("trip_distance_km", { precision: 8, scale: 2 }).notNull(),
  priceNet: decimal("price_net", { precision: 12, scale: 2 }).notNull(),
  priceVat: decimal("price_vat", { precision: 12, scale: 2 }).notNull(),
  priceTotal: decimal("price_total", { precision: 12, scale: 2 }).notNull(),
  totalScore: decimal("total_score", { precision: 5, scale: 4 }).notNull(),
  advanceBookingOnly: boolean("advance_booking_only").notNull().default(false),
  status: varchar("status", { length: 32 }).notNull().default("offered"),
  createdAt: bigint("created_at", { mode: "number" }).notNull().$defaultFn(() => Date.now()),
});
export type MatchResultRow = typeof matchResults.$inferSelect;

export const assetRatings = mysqlTable("asset_ratings", {
  id: int("id").primaryKey().autoincrement(),
  sampleId: varchar("sample_id", { length: 64 }).notNull().unique(),
  ownerTenantId: varchar("owner_tenant_id", { length: 64 }).notNull(),
  scoreSatisfaction: decimal("score_satisfaction", { precision: 3, scale: 1 }),
  scoreSpeed: decimal("score_speed", { precision: 3, scale: 1 }),
  scoreDelivery: decimal("score_delivery", { precision: 3, scale: 1 }),
  scoreEngagement: decimal("score_engagement", { precision: 3, scale: 1 }),
  verified: boolean("verified").notNull().default(true),
  createdAt: bigint("created_at", { mode: "number" }).notNull().$defaultFn(() => Date.now()),
});
export type AssetRatingRow = typeof assetRatings.$inferSelect;
