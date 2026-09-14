import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, boolean, json, double } from "drizzle-orm/mysql-core";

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
export const auditLogs = mysqlTable("audit_logs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId"),
  tenantId: varchar("tenantId", { length: 64 }),
  action: varchar("action", { length: 100 }).notNull(),
  entityType: varchar("entityType", { length: 64 }),
  entityId: varchar("entityId", { length: 64 }),
  ipAddress: varchar("ipAddress", { length: 45 }),
  userAgent: text("userAgent"),
  metadata: json("metadata"),
  auditStatus: mysqlEnum("auditStatus", ["success", "failure", "blocked"]).default("success").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AuditLog = typeof auditLogs.$inferSelect;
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
export const tenants = mysqlTable("tenants", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  commercialRegNo: varchar("commercialRegNo", { length: 20 }),
  vatNumber: varchar("vatNumber", { length: 20 }),
  city: varchar("city", { length: 100 }),
  address: text("address"),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 320 }),
  plan: mysqlEnum("plan", ["starter", "professional", "enterprise"]).default("starter").notNull(),
  status: mysqlEnum("status", ["active", "suspended", "archived"]).default("active").notNull(),
  settings: json("settings"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Tenant = typeof tenants.$inferSelect;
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

// ═══════════════════════════════════════════════════════════════
// PLATFORM KERNEL TABLES — client → service → package → addons
// ═══════════════════════════════════════════════════════════════

/** Service catalog — commercial services/verticals offered by HRB */
export const services = mysqlTable("services", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 255 }).notNull(),
  nameEn: varchar("nameEn", { length: 255 }),
  category: mysqlEnum("category", ["logistics", "spare_parts", "ecommerce", "accounting", "inventory", "assets", "agriculture", "ops", "documents", "ai"]).notNull(),
  description: text("description"),
  status: mysqlEnum("status", ["active", "inactive", "dead_seed"]).default("active").notNull(),
  config: json("config"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Service = typeof services.$inferSelect;
export type InsertService = typeof services.$inferInsert;

/** Packages — subscription tiers attached to one service */
export const packages = mysqlTable("packages", {
  id: int("id").autoincrement().primaryKey(),
  serviceId: int("serviceId").notNull(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 255 }).notNull(),
  nameEn: varchar("nameEn", { length: 255 }),
  priceMonthlySar: double("priceMonthlySar").default(0),
  limits: json("limits"),
  features: json("features"),
  status: mysqlEnum("status", ["active", "inactive", "archived"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Package = typeof packages.$inferSelect;
export type InsertPackage = typeof packages.$inferInsert;

/** Add-ons — optional modules such as POS, cameras, sensors, GPS, ZATCA */
export const addons = mysqlTable("addons", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 255 }).notNull(),
  nameEn: varchar("nameEn", { length: 255 }),
  addonType: mysqlEnum("addonType", ["module", "integration", "device", "ai", "workflow", "report", "compliance"]).notNull(),
  description: text("description"),
  priceMonthlySar: double("priceMonthlySar").default(0),
  configSchema: json("configSchema"),
  status: mysqlEnum("status", ["active", "inactive", "dead_seed"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Addon = typeof addons.$inferSelect;
export type InsertAddon = typeof addons.$inferInsert;

/** Package add-ons — allowed/default add-ons per package */
export const packageAddons = mysqlTable("package_addons", {
  id: int("id").autoincrement().primaryKey(),
  packageId: int("packageId").notNull(),
  addonId: int("addonId").notNull(),
  included: boolean("included").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PackageAddon = typeof packageAddons.$inferSelect;
export type InsertPackageAddon = typeof packageAddons.$inferInsert;

/** Tenant subscriptions — selected service/package per tenant */
export const tenantSubscriptions = mysqlTable("tenant_subscriptions", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  serviceId: int("serviceId").notNull(),
  packageId: int("packageId").notNull(),
  status: mysqlEnum("status", ["trial", "active", "past_due", "suspended", "cancelled"]).default("trial").notNull(),
  startsAt: timestamp("startsAt").defaultNow().notNull(),
  endsAt: timestamp("endsAt"),
  billingCycle: mysqlEnum("billingCycle", ["monthly", "quarterly", "yearly"]).default("monthly").notNull(),
  metadata: json("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type TenantSubscription = typeof tenantSubscriptions.$inferSelect;
export type InsertTenantSubscription = typeof tenantSubscriptions.$inferInsert;

/** Tenant enabled modules — concrete features/add-ons enabled for a tenant */
export const tenantEnabledModules = mysqlTable("tenant_enabled_modules", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  moduleCode: varchar("moduleCode", { length: 100 }).notNull(),
  sourceType: mysqlEnum("sourceType", ["service", "package", "addon", "integration", "dead_seed"]).notNull(),
  sourceId: int("sourceId"),
  enabled: boolean("enabled").default(true).notNull(),
  config: json("config"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type TenantEnabledModule = typeof tenantEnabledModules.$inferSelect;
export type InsertTenantEnabledModule = typeof tenantEnabledModules.$inferInsert;

/** Room registry — Microkernel rooms and their lifecycle */
export const roomRegistry = mysqlTable("room_registry", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 255 }).notNull(),
  nameEn: varchar("nameEn", { length: 255 }),
  roomNumber: int("roomNumber").notNull(),
  status: mysqlEnum("status", ["planned", "seed", "active", "disabled", "archived"]).default("planned").notNull(),
  kernelBoundary: json("kernelBoundary"),
  config: json("config"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type RoomRegistry = typeof roomRegistry.$inferSelect;
export type InsertRoomRegistry = typeof roomRegistry.$inferInsert;

/** Dead seeds — future capabilities reserved behind feature flags/contracts */
export const deadSeeds = mysqlTable("dead_seeds", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 100 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 255 }).notNull(),
  seedType: mysqlEnum("seedType", ["code", "contract", "reservation"]).notNull(),
  roomCode: varchar("roomCode", { length: 64 }),
  status: mysqlEnum("status", ["reserved", "flag_off", "ready", "activated", "rejected"]).default("reserved").notNull(),
  activationCriteria: json("activationCriteria"),
  riskNotes: text("riskNotes"),
  ownerUserId: int("ownerUserId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type DeadSeed = typeof deadSeeds.$inferSelect;
export type InsertDeadSeed = typeof deadSeeds.$inferInsert;

/** Evidence records — no important business record without evidence */
export const evidenceRecords = mysqlTable("evidence_records", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  evidenceType: mysqlEnum("evidenceType", ["document", "image", "audio", "video", "barcode", "qr", "gps", "signature", "api_payload"]).notNull(),
  storagePath: varchar("storagePath", { length: 500 }),
  contentHash: varchar("contentHash", { length: 128 }),
  capturedLat: double("capturedLat"),
  capturedLng: double("capturedLng"),
  capturedAt: timestamp("capturedAt"),
  source: varchar("source", { length: 100 }),
  metadata: json("metadata"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type EvidenceRecord = typeof evidenceRecords.$inferSelect;
export type InsertEvidenceRecord = typeof evidenceRecords.$inferInsert;

/** Evidence links — attach evidence to invoices, inventory movements, trips, etc. */
export const evidenceLinks = mysqlTable("evidence_links", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: int("tenantId").notNull(),
  evidenceId: int("evidenceId").notNull(),
  entityType: varchar("entityType", { length: 100 }).notNull(),
  entityId: int("entityId").notNull(),
  required: boolean("required").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type EvidenceLink = typeof evidenceLinks.$inferSelect;
export type InsertEvidenceLink = typeof evidenceLinks.$inferInsert;
