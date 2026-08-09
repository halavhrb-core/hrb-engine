var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// drizzle/schema.ts
var schema_exports = {};
__export(schema_exports, {
  auditLogs: () => auditLogs,
  customers: () => customers,
  devices: () => devices,
  documents: () => documents,
  drivers: () => drivers,
  expenses: () => expenses,
  incidents: () => incidents,
  integrations: () => integrations,
  invoices: () => invoices,
  locations: () => locations,
  notifications: () => notifications,
  otpCodes: () => otpCodes,
  rolePermissions: () => rolePermissions,
  sessions: () => sessions,
  shipments: () => shipments,
  tenants: () => tenants,
  transportRequests: () => transportRequests,
  tripTracking: () => tripTracking,
  trips: () => trips,
  users: () => users,
  vehicles: () => vehicles
});
import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, boolean, json, double } from "drizzle-orm/mysql-core";
var users, sessions, otpCodes, auditLogs, rolePermissions, tenants, locations, customers, vehicles, drivers, transportRequests, shipments, trips, tripTracking, incidents, expenses, invoices, devices, notifications, documents, integrations;
var init_schema = __esm({
  "drizzle/schema.ts"() {
    "use strict";
    users = mysqlTable("users", {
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
      lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull()
    });
    sessions = mysqlTable("sessions", {
      id: int("id").autoincrement().primaryKey(),
      userId: int("userId").notNull(),
      refreshToken: varchar("refreshToken", { length: 512 }).notNull().unique(),
      refreshTokenHash: varchar("refreshTokenHash", { length: 128 }).notNull(),
      deviceInfo: text("deviceInfo"),
      ipAddress: varchar("ipAddress", { length: 45 }),
      expiresAt: timestamp("expiresAt").notNull(),
      revoked: boolean("revoked").default(false).notNull(),
      createdAt: timestamp("createdAt").defaultNow().notNull()
    });
    otpCodes = mysqlTable("otp_codes", {
      id: int("id").autoincrement().primaryKey(),
      email: varchar("email", { length: 320 }).notNull(),
      codeHash: varchar("codeHash", { length: 128 }).notNull(),
      purpose: mysqlEnum("purpose", ["login", "password_reset", "email_verify"]).default("login").notNull(),
      attempts: int("attempts").default(0).notNull(),
      maxAttempts: int("maxAttempts").default(5).notNull(),
      expiresAt: timestamp("expiresAt").notNull(),
      used: boolean("used").default(false).notNull(),
      ipAddress: varchar("ipAddress", { length: 45 }),
      createdAt: timestamp("createdAt").defaultNow().notNull()
    });
    auditLogs = mysqlTable("audit_logs", {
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
      createdAt: timestamp("createdAt").defaultNow().notNull()
    });
    rolePermissions = mysqlTable("role_permissions", {
      id: int("id").autoincrement().primaryKey(),
      tenantId: varchar("tenantId", { length: 64 }).default("default").notNull(),
      roleName: varchar("roleName", { length: 64 }).notNull(),
      permissions: json("permissions").notNull(),
      createdAt: timestamp("createdAt").defaultNow().notNull(),
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    tenants = mysqlTable("tenants", {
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
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    locations = mysqlTable("locations", {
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
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    customers = mysqlTable("customers", {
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
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    vehicles = mysqlTable("vehicles", {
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
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    drivers = mysqlTable("drivers", {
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
      rating: double("rating").default(5),
      totalTrips: int("totalTrips").default(0),
      totalDistanceKm: double("totalDistanceKm").default(0),
      assignedVehicleId: int("assignedVehicleId"),
      createdAt: timestamp("createdAt").defaultNow().notNull(),
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    transportRequests = mysqlTable("transport_requests", {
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
      isInsured: boolean("isInsured").default(false),
      insuranceValue: double("insuranceValue"),
      createdAt: timestamp("createdAt").defaultNow().notNull(),
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    shipments = mysqlTable("shipments", {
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
      insuranceActive: boolean("insuranceActive").default(false),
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
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    trips = mysqlTable("trips", {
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
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    tripTracking = mysqlTable("trip_tracking", {
      id: int("id").autoincrement().primaryKey(),
      tripId: int("tripId").notNull(),
      lat: double("lat").notNull(),
      lng: double("lng").notNull(),
      speedKmh: double("speedKmh"),
      heading: double("heading"),
      altitude: double("altitude"),
      accuracy: double("accuracy"),
      timestamp: timestamp("timestamp").defaultNow().notNull()
    });
    incidents = mysqlTable("incidents", {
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
      createdAt: timestamp("createdAt").defaultNow().notNull()
    });
    expenses = mysqlTable("expenses", {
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
      createdAt: timestamp("createdAt").defaultNow().notNull()
    });
    invoices = mysqlTable("invoices", {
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
      createdAt: timestamp("createdAt").defaultNow().notNull()
    });
    devices = mysqlTable("devices", {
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
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
    notifications = mysqlTable("notifications", {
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
      createdAt: timestamp("createdAt").defaultNow().notNull()
    });
    documents = mysqlTable("documents", {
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
      createdAt: timestamp("createdAt").defaultNow().notNull()
    });
    integrations = mysqlTable("integrations", {
      id: int("id").autoincrement().primaryKey(),
      tenantId: int("tenantId").notNull(),
      serviceName: varchar("serviceName", { length: 100 }).notNull(),
      serviceType: mysqlEnum("serviceType", ["gps", "sms", "email", "payment", "government", "insurance", "maps", "whatsapp", "erp", "zatca"]).notNull(),
      status: mysqlEnum("status", ["connected", "disconnected", "error", "pending"]).default("disconnected").notNull(),
      config: json("config"),
      lastSyncAt: timestamp("lastSyncAt"),
      createdAt: timestamp("createdAt").defaultNow().notNull(),
      updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
    });
  }
});

// server/_core/index.ts
import "dotenv/config";
import express2 from "express";
import { createServer } from "http";
import net from "net";
import cookieParser from "cookie-parser";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

// shared/const.ts
var COOKIE_NAME = "app_session_id";
var ONE_YEAR_MS = 1e3 * 60 * 60 * 24 * 365;
var AXIOS_TIMEOUT_MS = 3e4;
var UNAUTHED_ERR_MSG = "Please login (10001)";
var NOT_ADMIN_ERR_MSG = "You do not have required permission (10002)";
var OAUTH_STATE_COOKIE = "__Host-oauth_state";
var decodeOAuthState = (state) => {
  let decoded;
  try {
    decoded = atob(state);
  } catch {
    return { redirectUri: "" };
  }
  try {
    const parsed = JSON.parse(decoded);
    if (parsed && typeof parsed.redirectUri === "string") return parsed;
  } catch {
  }
  return { redirectUri: decoded };
};

// server/_core/oauth.ts
import { parse as parseCookieHeader2 } from "cookie";

// server/db.ts
init_schema();
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";

// server/_core/env.ts
var ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? ""
};

// server/db.ts
var _db = null;
async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}
async function upsertUser(user) {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }
  try {
    const values = {
      openId: user.openId
    };
    const updateSet = {};
    const textFields = ["name", "email", "loginMethod"];
    const assignNullable = (field) => {
      const value = user[field];
      if (value === void 0) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };
    textFields.forEach(assignNullable);
    if (user.lastSignedIn !== void 0) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== void 0) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }
    if (!values.lastSignedIn) {
      values.lastSignedIn = /* @__PURE__ */ new Date();
    }
    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = /* @__PURE__ */ new Date();
    }
    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}
async function getUserByOpenId(openId) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return void 0;
  }
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : void 0;
}

// server/_core/cookies.ts
function isSecureRequest(req) {
  if (req.protocol === "https") return true;
  const forwardedProto = req.headers["x-forwarded-proto"];
  if (!forwardedProto) return false;
  const protoList = Array.isArray(forwardedProto) ? forwardedProto : forwardedProto.split(",");
  return protoList.some((proto) => proto.trim().toLowerCase() === "https");
}
function getSessionCookieOptions(req) {
  return {
    httpOnly: true,
    path: "/",
    sameSite: "none",
    secure: isSecureRequest(req)
  };
}

// shared/_core/errors.ts
var HttpError = class extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.name = "HttpError";
  }
};
var ForbiddenError = (msg) => new HttpError(403, msg);

// server/_core/sdk.ts
import axios from "axios";
import { parse as parseCookieHeader } from "cookie";
import { SignJWT, jwtVerify } from "jose";
var isNonEmptyString = (value) => typeof value === "string" && value.length > 0;
var EXCHANGE_TOKEN_PATH = `/webdev.v1.WebDevAuthPublicService/ExchangeToken`;
var GET_USER_INFO_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfo`;
var GET_USER_INFO_WITH_JWT_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`;
var OAuthService = class {
  constructor(client) {
    this.client = client;
    console.log("[OAuth] Initialized with baseURL:", ENV.oAuthServerUrl);
    if (!ENV.oAuthServerUrl) {
      console.error(
        "[OAuth] ERROR: OAUTH_SERVER_URL is not configured! Set OAUTH_SERVER_URL environment variable."
      );
    }
  }
  decodeState(state) {
    return decodeOAuthState(state).redirectUri;
  }
  async getTokenByCode(code, state) {
    const payload = {
      clientId: ENV.appId,
      grantType: "authorization_code",
      code,
      redirectUri: this.decodeState(state)
    };
    const { data } = await this.client.post(
      EXCHANGE_TOKEN_PATH,
      payload
    );
    return data;
  }
  async getUserInfoByToken(token) {
    const { data } = await this.client.post(
      GET_USER_INFO_PATH,
      {
        accessToken: token.accessToken
      }
    );
    return data;
  }
};
var createOAuthHttpClient = () => axios.create({
  baseURL: ENV.oAuthServerUrl,
  timeout: AXIOS_TIMEOUT_MS
});
var SDKServer = class {
  client;
  oauthService;
  constructor(client = createOAuthHttpClient()) {
    this.client = client;
    this.oauthService = new OAuthService(this.client);
  }
  deriveLoginMethod(platforms, fallback) {
    if (fallback && fallback.length > 0) return fallback;
    if (!Array.isArray(platforms) || platforms.length === 0) return null;
    const set = new Set(
      platforms.filter((p) => typeof p === "string")
    );
    if (set.has("REGISTERED_PLATFORM_EMAIL")) return "email";
    if (set.has("REGISTERED_PLATFORM_GOOGLE")) return "google";
    if (set.has("REGISTERED_PLATFORM_APPLE")) return "apple";
    if (set.has("REGISTERED_PLATFORM_MICROSOFT") || set.has("REGISTERED_PLATFORM_AZURE"))
      return "microsoft";
    if (set.has("REGISTERED_PLATFORM_GITHUB")) return "github";
    const first = Array.from(set)[0];
    return first ? first.toLowerCase() : null;
  }
  /**
   * Exchange OAuth authorization code for access token
   * @example
   * const tokenResponse = await sdk.exchangeCodeForToken(code, state);
   */
  async exchangeCodeForToken(code, state) {
    return this.oauthService.getTokenByCode(code, state);
  }
  /**
   * Get user information using access token
   * @example
   * const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
   */
  async getUserInfo(accessToken) {
    const data = await this.oauthService.getUserInfoByToken({
      accessToken
    });
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  parseCookies(cookieHeader) {
    if (!cookieHeader) {
      return /* @__PURE__ */ new Map();
    }
    const parsed = parseCookieHeader(cookieHeader);
    return new Map(Object.entries(parsed));
  }
  getSessionSecret() {
    const secret = ENV.cookieSecret;
    return new TextEncoder().encode(secret);
  }
  /**
   * Create a session token for a Manus user openId
   * @example
   * const sessionToken = await sdk.createSessionToken(userInfo.openId);
   */
  async createSessionToken(openId, options = {}) {
    return this.signSession(
      {
        openId,
        appId: ENV.appId,
        name: options.name || ""
      },
      options
    );
  }
  async signSession(payload, options = {}) {
    const issuedAt = Date.now();
    const expiresInMs = options.expiresInMs ?? ONE_YEAR_MS;
    const expirationSeconds = Math.floor((issuedAt + expiresInMs) / 1e3);
    const secretKey = this.getSessionSecret();
    return new SignJWT({
      openId: payload.openId,
      appId: payload.appId,
      name: payload.name
    }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setExpirationTime(expirationSeconds).sign(secretKey);
  }
  async verifySession(cookieValue) {
    if (!cookieValue) {
      console.warn("[Auth] Missing session cookie");
      return null;
    }
    try {
      const secretKey = this.getSessionSecret();
      const { payload } = await jwtVerify(cookieValue, secretKey, {
        algorithms: ["HS256"]
      });
      const { openId, appId, name } = payload;
      if (!isNonEmptyString(openId) || !isNonEmptyString(appId) || !isNonEmptyString(name)) {
        console.warn("[Auth] Session payload missing required fields");
        return null;
      }
      return {
        openId,
        appId,
        name
      };
    } catch (error) {
      console.warn("[Auth] Session verification failed", String(error));
      return null;
    }
  }
  async getUserInfoWithJwt(jwtToken) {
    const payload = {
      jwtToken,
      projectId: ENV.appId
    };
    const { data } = await this.client.post(
      GET_USER_INFO_WITH_JWT_PATH,
      payload
    );
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  async authenticateRequest(req) {
    const cookies = this.parseCookies(req.headers.cookie);
    let sessionToken = cookies.get(COOKIE_NAME);
    if (!sessionToken) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        sessionToken = authHeader.slice(7);
      }
    }
    const session = await this.verifySession(sessionToken);
    if (!session) {
      throw ForbiddenError("Invalid session cookie");
    }
    if (session.openId.startsWith(CRON_OPEN_ID_PREFIX)) {
      const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
      const taskUid = userInfo.taskUid ?? null;
      if (!taskUid) {
        throw ForbiddenError("Cron session missing task_uid");
      }
      return buildCronUser(userInfo);
    }
    const sessionUserId = session.openId;
    const signedInAt = /* @__PURE__ */ new Date();
    let user = await getUserByOpenId(sessionUserId);
    if (!user) {
      try {
        const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
        await upsertUser({
          openId: userInfo.openId,
          name: userInfo.name || null,
          email: userInfo.email ?? null,
          loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
          lastSignedIn: signedInAt
        });
        user = await getUserByOpenId(userInfo.openId);
      } catch (error) {
        console.error("[Auth] Failed to sync user from OAuth:", error);
        throw ForbiddenError("Failed to sync user info");
      }
    }
    if (!user) {
      throw ForbiddenError("User not found");
    }
    await upsertUser({
      openId: user.openId,
      lastSignedIn: signedInAt
    });
    return user;
  }
};
var CRON_OPEN_ID_PREFIX = "cron_";
function buildCronUser(userInfo) {
  const now = /* @__PURE__ */ new Date();
  return {
    id: -1,
    openId: userInfo.openId,
    name: userInfo.name || "Manus Scheduled Task",
    email: null,
    loginMethod: null,
    role: "user",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    taskUid: userInfo.taskUid ?? void 0,
    isCron: true
  };
}
var sdk = new SDKServer();

// server/_core/oauth.ts
function getQueryParam(req, key) {
  const value = req.query[key];
  return typeof value === "string" ? value : void 0;
}
function registerOAuthRoutes(app) {
  app.get("/api/oauth/callback", async (req, res) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");
    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }
    const { nonce } = decodeOAuthState(state);
    const expectedNonce = parseCookieHeader2(req.headers.cookie ?? "")[OAUTH_STATE_COOKIE];
    if (!nonce || nonce !== expectedNonce) {
      res.status(403).json({ error: "invalid oauth state" });
      return;
    }
    res.clearCookie(OAUTH_STATE_COOKIE, { path: "/", secure: true, sameSite: "none" });
    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
      if (!userInfo.openId) {
        res.status(400).json({ error: "openId missing from user info" });
        return;
      }
      await upsertUser({
        openId: userInfo.openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
        lastSignedIn: /* @__PURE__ */ new Date()
      });
      const sessionToken = await sdk.createSessionToken(userInfo.openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS
      });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.redirect(302, "/");
    } catch (error) {
      console.error("[OAuth] Callback failed", error);
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });
}

// server/_core/storageProxy.ts
function registerStorageProxy(app) {
  app.get("/manus-storage/*", async (req, res) => {
    const key = req.params[0];
    if (!key) {
      res.status(400).send("Missing storage key");
      return;
    }
    if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
      res.status(500).send("Storage proxy not configured");
      return;
    }
    try {
      const forgeUrl = new URL(
        "v1/storage/presign/get",
        ENV.forgeApiUrl.replace(/\/+$/, "") + "/"
      );
      forgeUrl.searchParams.set("path", key);
      const forgeResp = await fetch(forgeUrl, {
        headers: { Authorization: `Bearer ${ENV.forgeApiKey}` }
      });
      if (!forgeResp.ok) {
        const body = await forgeResp.text().catch(() => "");
        console.error(`[StorageProxy] forge error: ${forgeResp.status} ${body}`);
        res.status(502).send("Storage backend error");
        return;
      }
      const { url } = await forgeResp.json();
      if (!url) {
        res.status(502).send("Empty signed URL from backend");
        return;
      }
      res.set("Cache-Control", "no-store");
      res.redirect(307, url);
    } catch (err) {
      console.error("[StorageProxy] failed:", err);
      res.status(502).send("Storage proxy error");
    }
  });
}

// server/_core/systemRouter.ts
import { z } from "zod";

// server/_core/notification.ts
import { TRPCError } from "@trpc/server";
var TITLE_MAX_LENGTH = 1200;
var CONTENT_MAX_LENGTH = 2e4;
var trimValue = (value) => value.trim();
var isNonEmptyString2 = (value) => typeof value === "string" && value.trim().length > 0;
var buildEndpointUrl = (baseUrl) => {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(
    "webdevtoken.v1.WebDevService/SendNotification",
    normalizedBase
  ).toString();
};
var validatePayload = (input) => {
  if (!isNonEmptyString2(input.title)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Notification title is required."
    });
  }
  if (!isNonEmptyString2(input.content)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Notification content is required."
    });
  }
  const title = trimValue(input.title);
  const content = trimValue(input.content);
  if (title.length > TITLE_MAX_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Notification title must be at most ${TITLE_MAX_LENGTH} characters.`
    });
  }
  if (content.length > CONTENT_MAX_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Notification content must be at most ${CONTENT_MAX_LENGTH} characters.`
    });
  }
  return { title, content };
};
async function notifyOwner(payload) {
  const { title, content } = validatePayload(payload);
  if (!ENV.forgeApiUrl) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Notification service URL is not configured."
    });
  }
  if (!ENV.forgeApiKey) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Notification service API key is not configured."
    });
  }
  const endpoint = buildEndpointUrl(ENV.forgeApiUrl);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${ENV.forgeApiKey}`,
        "content-type": "application/json",
        "connect-protocol-version": "1"
      },
      body: JSON.stringify({ title, content })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.warn(
        `[Notification] Failed to notify owner (${response.status} ${response.statusText})${detail ? `: ${detail}` : ""}`
      );
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[Notification] Error calling notification service:", error);
    return false;
  }
}

// server/_core/trpc.ts
import { initTRPC, TRPCError as TRPCError4 } from "@trpc/server";
import superjson from "superjson";

// server/auth/enterpriseAccess.ts
init_schema();
import { eq as eq4 } from "drizzle-orm";
import { TRPCError as TRPCError3 } from "@trpc/server";

// shared/enterprise-modules.ts
var MODULE_CODES = [
  "dashboard",
  "crm",
  "purchasing",
  "inventory",
  "accounting",
  "hr",
  "documents",
  "locations",
  "analytics",
  "alerts",
  "integrations",
  "reports",
  "settings",
  "admin",
  "logistics",
  "monitoring",
  "manufacturing",
  "agriculture",
  "construction",
  "retail",
  "maintenance",
  "office_services"
];
var ENTERPRISE_MODULE_CATALOG = [
  { id: "dashboard", labelAr: "\u0645\u0631\u0643\u0632 \u0627\u0644\u0642\u064A\u0627\u062F\u0629", labelEn: "Command Center", descriptionAr: "\u0644\u0648\u062D\u0629 \u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A \u0648\u0627\u0644\u062A\u0646\u0628\u064A\u0647\u0627\u062A \u0627\u0644\u0639\u0627\u0645\u0629", kind: "core" },
  { id: "crm", labelAr: "\u0627\u0644\u0639\u0645\u0644\u0627\u0621 \u0648\u0627\u0644\u0645\u0628\u064A\u0639\u0627\u062A", labelEn: "CRM & Sales", descriptionAr: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0639\u0645\u0644\u0627\u0621 \u0648\u0627\u0644\u0639\u0631\u0648\u0636 \u0648\u0627\u0644\u0639\u0642\u0648\u062F", kind: "core" },
  { id: "purchasing", labelAr: "\u0627\u0644\u0645\u0634\u062A\u0631\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0631\u062F\u0648\u0646", labelEn: "Purchasing", descriptionAr: "\u0637\u0644\u0628\u0627\u062A \u0627\u0644\u0634\u0631\u0627\u0621 \u0648\u0633\u0644\u0633\u0644\u0629 \u0627\u0644\u062A\u0648\u0631\u064A\u062F", kind: "core" },
  { id: "inventory", labelAr: "\u0627\u0644\u0645\u062E\u0632\u0648\u0646", labelEn: "Inventory", descriptionAr: "\u0627\u0644\u0623\u0635\u0646\u0627\u0641 \u0648\u0627\u0644\u062D\u0631\u0643\u0627\u062A \u0648\u0627\u0644\u062C\u0631\u062F", kind: "core" },
  { id: "accounting", labelAr: "\u0627\u0644\u0645\u062D\u0627\u0633\u0628\u0629 \u0648\u0627\u0644\u0645\u0627\u0644\u064A\u0629", labelEn: "Accounting", descriptionAr: "\u0627\u0644\u062D\u0633\u0627\u0628\u0627\u062A \u0648\u0627\u0644\u0641\u0648\u0627\u062A\u064A\u0631 \u0648\u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631 \u0627\u0644\u0645\u0627\u0644\u064A\u0629", kind: "core" },
  { id: "hr", labelAr: "\u0627\u0644\u0645\u0648\u0627\u0631\u062F \u0627\u0644\u0628\u0634\u0631\u064A\u0629", labelEn: "Human Resources", descriptionAr: "\u0627\u0644\u0645\u0648\u0638\u0641\u0648\u0646 \u0648\u0627\u0644\u062D\u0636\u0648\u0631 \u0648\u0627\u0644\u0631\u0648\u0627\u062A\u0628", kind: "core" },
  { id: "documents", labelAr: "\u0627\u0644\u0645\u0633\u062A\u0646\u062F\u0627\u062A \u0648\u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0627\u062A", labelEn: "Documents", descriptionAr: "\u0627\u0644\u0623\u0631\u0634\u0641\u0629 \u0648\u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0627\u062A \u0648\u0627\u0644\u0628\u062D\u062B", kind: "core" },
  { id: "locations", labelAr: "\u0627\u0644\u0645\u0648\u0627\u0642\u0639 \u0648\u0627\u0644\u0623\u0635\u0648\u0644", labelEn: "Locations & Assets", descriptionAr: "\u0627\u0644\u0641\u0631\u0648\u0639 \u0648\u0627\u0644\u0645\u0633\u062A\u0648\u062F\u0639\u0627\u062A \u0648\u0627\u0644\u0645\u0631\u0627\u0641\u0642 \u0648\u0627\u0644\u0623\u0635\u0648\u0644", kind: "core" },
  { id: "analytics", labelAr: "\u0627\u0644\u062A\u062D\u0644\u064A\u0644\u0627\u062A", labelEn: "Analytics", descriptionAr: "\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062A \u0648\u0627\u0644\u062A\u062D\u0644\u064A\u0644\u0627\u062A \u0627\u0644\u0625\u062F\u0627\u0631\u064A\u0629", kind: "core" },
  { id: "alerts", labelAr: "\u0627\u0644\u062A\u0646\u0628\u064A\u0647\u0627\u062A", labelEn: "Alerts", descriptionAr: "\u0645\u0631\u0643\u0632 \u0627\u0644\u062A\u0646\u0628\u064A\u0647\u0627\u062A \u0627\u0644\u062A\u0634\u063A\u064A\u0644\u064A\u0629", kind: "core" },
  { id: "integrations", labelAr: "\u0627\u0644\u062A\u0643\u0627\u0645\u0644\u0627\u062A", labelEn: "Integrations", descriptionAr: "\u0625\u062F\u0627\u0631\u0629 \u0645\u0648\u0635\u0644\u0627\u062A \u0627\u0644\u062E\u062F\u0645\u0627\u062A \u0627\u0644\u062E\u0627\u0631\u062C\u064A\u0629", kind: "core" },
  { id: "reports", labelAr: "\u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631", labelEn: "Reports", descriptionAr: "\u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631 \u0627\u0644\u0645\u0648\u062D\u062F\u0629 \u0648\u0627\u0644\u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u062A\u0635\u062F\u064A\u0631", kind: "core" },
  { id: "settings", labelAr: "\u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A", labelEn: "Settings", descriptionAr: "\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0648\u0627\u0644\u0645\u0646\u0635\u0629", kind: "core" },
  { id: "admin", labelAr: "\u0627\u0644\u062D\u0648\u0643\u0645\u0629 \u0648\u0627\u0644\u0625\u062F\u0627\u0631\u0629", labelEn: "Administration", descriptionAr: "\u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645\u0648\u0646 \u0648\u0627\u0644\u0623\u062F\u0648\u0627\u0631 \u0648\u0633\u062C\u0644 \u0627\u0644\u062A\u062F\u0642\u064A\u0642", kind: "core" },
  { id: "logistics", labelAr: "\u0627\u0644\u062E\u062F\u0645\u0627\u062A \u0627\u0644\u0644\u0648\u062C\u0633\u062A\u064A\u0629 \u0648\u0627\u0644\u0623\u0633\u0637\u0648\u0644", labelEn: "Logistics & Fleet", descriptionAr: "\u0627\u0644\u0634\u062D\u0646\u0627\u062A \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0648\u0627\u0644\u0623\u0633\u0637\u0648\u0644 \u0648\u0627\u0644\u062A\u062A\u0628\u0639", kind: "service" },
  { id: "monitoring", labelAr: "\u0627\u0644\u0645\u0631\u0627\u0642\u0628\u0629 \u0648\u0625\u0646\u062A\u0631\u0646\u062A \u0627\u0644\u0623\u0634\u064A\u0627\u0621", labelEn: "Monitoring & IoT", descriptionAr: "\u0627\u0644\u062D\u0633\u0627\u0633\u0627\u062A \u0648\u0627\u0644\u0643\u0627\u0645\u064A\u0631\u0627\u062A \u0648\u0627\u0644\u0645\u0631\u0627\u0642\u0628\u0629", kind: "service" },
  { id: "manufacturing", labelAr: "\u0627\u0644\u062A\u0635\u0646\u064A\u0639 \u0648\u0627\u0644\u0645\u0635\u0627\u0646\u0639", labelEn: "Manufacturing", descriptionAr: "\u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0645\u0635\u0627\u0646\u0639 \u0648\u0627\u0644\u0625\u0646\u062A\u0627\u062C \u0648\u0627\u0644\u062C\u0648\u062F\u0629", kind: "sector" },
  { id: "agriculture", labelAr: "\u0627\u0644\u0632\u0631\u0627\u0639\u0629 \u0648\u0627\u0644\u0645\u0632\u0627\u0631\u0639", labelEn: "Agriculture", descriptionAr: "\u0627\u0644\u0645\u0632\u0627\u0631\u0639 \u0648\u0627\u0644\u0645\u062D\u0627\u0635\u064A\u0644 \u0648\u0627\u0644\u062A\u062E\u0632\u064A\u0646 \u0627\u0644\u0628\u0627\u0631\u062F", kind: "sector" },
  { id: "construction", labelAr: "\u0627\u0644\u0645\u0642\u0627\u0648\u0644\u0627\u062A \u0648\u0627\u0644\u0645\u0634\u0627\u0631\u064A\u0639", labelEn: "Construction", descriptionAr: "\u0627\u0644\u0639\u0642\u0648\u062F \u0648\u0627\u0644\u0645\u0634\u0627\u0631\u064A\u0639 \u0648\u0627\u0644\u0645\u0633\u062A\u062E\u0644\u0635\u0627\u062A", kind: "sector" },
  { id: "retail", labelAr: "\u0627\u0644\u0645\u062A\u0627\u062C\u0631 \u0648\u0646\u0642\u0627\u0637 \u0627\u0644\u0628\u064A\u0639", labelEn: "Retail & POS", descriptionAr: "\u0627\u0644\u0645\u062A\u0627\u062C\u0631 \u0648\u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A \u0648\u0646\u0642\u0627\u0637 \u0627\u0644\u0628\u064A\u0639", kind: "sector" },
  { id: "maintenance", labelAr: "\u0627\u0644\u0635\u064A\u0627\u0646\u0629 \u0648\u0627\u0644\u062E\u062F\u0645\u0627\u062A", labelEn: "Maintenance", descriptionAr: "\u0623\u0648\u0627\u0645\u0631 \u0627\u0644\u0635\u064A\u0627\u0646\u0629 \u0648\u0627\u0644\u062E\u062F\u0645\u0627\u062A \u0627\u0644\u0645\u064A\u062F\u0627\u0646\u064A\u0629", kind: "sector" },
  { id: "office_services", labelAr: "\u0627\u0644\u062E\u062F\u0645\u0627\u062A \u0627\u0644\u0645\u0643\u062A\u0628\u064A\u0629", labelEn: "Office Services", descriptionAr: "\u0625\u062F\u0627\u0631\u0629 \u0645\u0639\u0627\u0645\u0644\u0627\u062A \u0648\u062E\u062F\u0645\u0627\u062A \u0627\u0644\u0645\u0624\u0633\u0633\u0627\u062A \u0648\u0627\u0644\u0623\u0641\u0631\u0627\u062F", kind: "sector" }
];
var CORE_MODULES = MODULE_CODES.filter(
  (code) => ENTERPRISE_MODULE_CATALOG.some((module) => module.id === code && module.kind === "core")
);
var DEFAULT_TENANT_MODULES = {
  BURQ: ["logistics", "monitoring"]
};
function isModuleCode(value) {
  return typeof value === "string" && MODULE_CODES.includes(value);
}
function asRecord(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}
function configuredModules(settings) {
  const root = asRecord(settings);
  if (!root) return null;
  const enterprise = asRecord(root.enterprise);
  const candidate = enterprise?.enabledModules ?? root.enabledModules ?? root.modules;
  return Array.isArray(candidate) ? candidate : null;
}
function normalizeEnabledModules(values) {
  const selected = new Set(CORE_MODULES);
  values.forEach((value) => {
    if (isModuleCode(value)) selected.add(value);
  });
  return MODULE_CODES.filter((code) => selected.has(code));
}
function resolveEnabledModules(settings, tenantCode) {
  const explicit = configuredModules(settings);
  if (explicit) return normalizeEnabledModules(explicit);
  const defaults = tenantCode ? DEFAULT_TENANT_MODULES[tenantCode.toUpperCase()] ?? [] : [];
  return normalizeEnabledModules(defaults);
}
function isModuleEnabled(enabledModules, module) {
  return enabledModules.includes(module);
}

// server/routers/_helpers.ts
import { TRPCError as TRPCError2 } from "@trpc/server";
var LEGACY_DEFAULT_TENANT_ID = 1;
function resolveTenantId(user) {
  const tenantRef = user.tenantId?.trim();
  if (!tenantRef) {
    throw new TRPCError2({
      code: "FORBIDDEN",
      message: "\u0645\u0631\u062C\u0639 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0645\u0641\u0642\u0648\u062F \u0645\u0646 \u0627\u0644\u062C\u0644\u0633\u0629"
    });
  }
  if (tenantRef === "default") {
    return LEGACY_DEFAULT_TENANT_ID;
  }
  if (!/^[1-9]\d*$/.test(tenantRef)) {
    throw new TRPCError2({
      code: "FORBIDDEN",
      message: "\u0645\u0631\u062C\u0639 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0641\u064A \u0627\u0644\u062C\u0644\u0633\u0629 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D"
    });
  }
  const tenantId = Number(tenantRef);
  if (!Number.isSafeInteger(tenantId)) {
    throw new TRPCError2({
      code: "FORBIDDEN",
      message: "\u0645\u0631\u062C\u0639 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0641\u064A \u0627\u0644\u062C\u0644\u0633\u0629 \u062E\u0627\u0631\u062C \u0627\u0644\u0646\u0637\u0627\u0642 \u0627\u0644\u0645\u0633\u0645\u0648\u062D"
    });
  }
  return tenantId;
}
async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError2({
      code: "SERVICE_UNAVAILABLE",
      message: "\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629 \u062D\u0627\u0644\u064A\u064B\u0627"
    });
  }
  return db;
}

// server/auth/rbac.ts
init_schema();
import { and as and2, eq as eq3 } from "drizzle-orm";

// server/auth/sessions.ts
init_schema();
import crypto from "crypto";
import { and, eq as eq2, gt } from "drizzle-orm";
import { SignJWT as SignJWT2, jwtVerify as jwtVerify2 } from "jose";
var ACCESS_TOKEN_EXPIRY = "30m";
var REFRESH_TOKEN_EXPIRY_DAYS = 7;
var TOKEN_ISSUER = "hrb-engine";
var TOKEN_AUDIENCE = "hrb-api";
function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters");
  }
  return new TextEncoder().encode(secret);
}
function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
function validateAccessTokenPayload(payload) {
  if (!Number.isSafeInteger(payload.userId) || payload.userId <= 0 || typeof payload.role !== "string" || payload.role.length === 0 || typeof payload.tenantId !== "string" || payload.tenantId.trim().length === 0 || !Number.isSafeInteger(payload.sid) || payload.sid <= 0 || typeof payload.jti !== "string" || payload.jti.length === 0) {
    return null;
  }
  return {
    userId: payload.userId,
    role: payload.role,
    tenantId: payload.tenantId.trim(),
    sid: payload.sid,
    jti: payload.jti
  };
}
async function createAccessToken(userId, role, tenantId, sessionId) {
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
    throw new Error("A valid session id is required for every access token");
  }
  return new SignJWT2({ userId, role, tenantId, sid: sessionId }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setJti(crypto.randomUUID()).setIssuedAt().setExpirationTime(ACCESS_TOKEN_EXPIRY).setIssuer(TOKEN_ISSUER).setAudience(TOKEN_AUDIENCE).sign(getSecret());
}
async function verifyAccessToken(token) {
  try {
    const { payload } = await jwtVerify2(token, getSecret(), {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE
    });
    const claims = validateAccessTokenPayload(payload);
    if (!claims) return null;
    const db = await getDb();
    if (!db) return null;
    const activeSessions = await db.select({ id: sessions.id }).from(sessions).where(and(
      eq2(sessions.id, claims.sid),
      eq2(sessions.userId, claims.userId),
      eq2(sessions.revoked, false),
      gt(sessions.expiresAt, /* @__PURE__ */ new Date())
    )).limit(1);
    if (activeSessions.length !== 1) return null;
    const userRows = await db.select({
      role: users.role,
      tenantId: users.tenantId,
      status: users.status
    }).from(users).where(eq2(users.id, claims.userId)).limit(1);
    const user = userRows[0];
    if (!user || user.status !== "active" || user.role !== claims.role || (user.tenantId || "default") !== claims.tenantId) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}
async function createSession(userId, ipAddress, deviceInfo) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const userRows = await db.select().from(users).where(eq2(users.id, userId)).limit(1);
  if (userRows.length === 0 || userRows[0].status !== "active") {
    throw new Error("Active user not found");
  }
  const user = userRows[0];
  const refreshToken = crypto.randomBytes(64).toString("hex");
  const refreshTokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1e3);
  const inserted = await db.insert(sessions).values({
    userId,
    // Never persist the bearer credential itself. Keep only its one-way hash.
    refreshToken: refreshTokenHash,
    refreshTokenHash,
    deviceInfo: deviceInfo || null,
    ipAddress: ipAddress || null,
    expiresAt,
    revoked: false
  }).$returningId();
  const sessionId = inserted[0]?.id;
  if (!sessionId) {
    throw new Error("Session creation did not return an id");
  }
  const accessToken = await createAccessToken(
    userId,
    user.role,
    user.tenantId || "default",
    sessionId
  );
  await db.insert(auditLogs).values({
    userId,
    tenantId: user.tenantId,
    action: "session_created",
    entityType: "session",
    entityId: String(sessionId),
    ipAddress,
    auditStatus: "success"
  });
  return { accessToken, refreshToken };
}
async function refreshSession(oldRefreshToken, ipAddress) {
  const db = await getDb();
  if (!db) return null;
  const oldHash = hashToken(oldRefreshToken);
  const sessionRows = await db.select().from(sessions).where(eq2(sessions.refreshTokenHash, oldHash)).limit(1);
  if (sessionRows.length === 0) return null;
  const session = sessionRows[0];
  if (session.revoked) {
    await db.update(sessions).set({ revoked: true }).where(eq2(sessions.userId, session.userId));
    await db.insert(auditLogs).values({
      userId: session.userId,
      action: "refresh_token_reuse_detected",
      entityType: "session",
      ipAddress,
      metadata: { reason: "Revoked token reused \u2014 all sessions invalidated" },
      auditStatus: "blocked"
    });
    return null;
  }
  if (/* @__PURE__ */ new Date() > session.expiresAt) {
    await db.update(sessions).set({ revoked: true }).where(eq2(sessions.id, session.id));
    await db.insert(auditLogs).values({
      userId: session.userId,
      action: "refresh_token_expired",
      entityType: "session",
      ipAddress,
      auditStatus: "failure"
    });
    return null;
  }
  await db.update(sessions).set({ revoked: true }).where(eq2(sessions.id, session.id));
  await db.insert(auditLogs).values({
    userId: session.userId,
    action: "token_refreshed",
    entityType: "session",
    entityId: String(session.id),
    ipAddress,
    auditStatus: "success"
  });
  return createSession(session.userId, ipAddress, session.deviceInfo || void 0);
}
async function revokeSession(refreshToken) {
  const db = await getDb();
  if (!db) return false;
  const hash = hashToken(refreshToken);
  await db.update(sessions).set({ revoked: true }).where(eq2(sessions.refreshTokenHash, hash));
  return true;
}
async function revokeAllUserSessions(userId, ipAddress) {
  const db = await getDb();
  if (!db) return;
  await db.update(sessions).set({ revoked: true }).where(eq2(sessions.userId, userId));
  await db.insert(auditLogs).values({
    userId,
    action: "all_sessions_revoked",
    entityType: "session",
    ipAddress,
    auditStatus: "success"
  });
}

// server/auth/rbac.ts
var RBAC_MODULES = [
  "dashboard",
  "fleet",
  "tracking",
  "locations",
  "manufacturing",
  "agriculture",
  "retail",
  "inventory",
  "monitoring",
  "accounting",
  "projects",
  "hr",
  "documents",
  "crm",
  "warehouse",
  "analytics",
  "alerts",
  "integrations",
  "notifications",
  "reports",
  "settings",
  "admin"
];
var RBAC_MODULE_SET = new Set(RBAC_MODULES);
var ROUTE_MODULE_MAP = {
  "/": "dashboard",
  "/dashboard": "dashboard",
  "/subscriber": "dashboard",
  "/onboarding": "settings",
  "/pricing": "admin",
  "/templates": "admin",
  "/logistics/customers": "fleet",
  "/logistics/transport-requests": "fleet",
  "/logistics/shipments": "fleet",
  "/logistics/trips": "fleet",
  "/logistics/tracking": "tracking",
  "/logistics/fleet": "fleet",
  "/logistics/drivers": "fleet",
  "/logistics/incidents": "fleet",
  "/logistics/expenses": "fleet",
  "/fleet": "fleet",
  "/tracking": "tracking",
  "/m/driver": "fleet",
  "/m/client": "dashboard",
  "/locations": "locations",
  "/locations/branches": "locations",
  "/locations/warehouses": "locations",
  "/locations/factories": "manufacturing",
  "/locations/farms": "agriculture",
  "/locations/stores": "retail",
  "/sectors/manufacturing": "manufacturing",
  "/sectors/agriculture": "agriculture",
  "/inventory": "inventory",
  "/inventory/items": "inventory",
  "/inventory/movements": "inventory",
  "/inventory/count": "inventory",
  "/inventory/spare-parts": "inventory",
  "/inventory/dead-stock": "inventory",
  "/monitoring": "monitoring",
  "/monitoring/sensors": "monitoring",
  "/monitoring/cameras": "monitoring",
  "/monitoring/goods": "monitoring",
  "/retail": "retail",
  "/retail/pos": "retail",
  "/retail/products": "retail",
  "/retail/customers": "retail",
  "/retail/reports": "retail",
  "/accounting": "accounting",
  "/accounting/chart-of-accounts": "accounting",
  "/accounting/journal-entries": "accounting",
  "/accounting/general-ledger": "accounting",
  "/accounting/trial-balance": "accounting",
  "/accounting/receivables": "accounting",
  "/accounting/payables": "accounting",
  "/accounting/banks": "accounting",
  "/accounting/cost-centers": "accounting",
  "/accounting/fixed-assets": "accounting",
  "/accounting/invoices": "accounting",
  "/accounting/tax-zakat": "accounting",
  "/accounting/reports": "accounting",
  "/projects": "projects",
  "/projects/list": "projects",
  "/projects/contracts": "projects",
  "/projects/boq": "projects",
  "/projects/progress-claims": "projects",
  "/projects/schedule": "projects",
  "/projects/resources": "projects",
  "/projects/quality-safety": "projects",
  "/hr": "hr",
  "/hr/org-chart": "hr",
  "/hr/employees": "hr",
  "/hr/attendance": "hr",
  "/hr/leaves": "hr",
  "/hr/payroll": "hr",
  "/hr/recruitment": "hr",
  "/hr/performance": "hr",
  "/hr/training": "hr",
  "/documents": "documents",
  "/documents/archive": "documents",
  "/documents/approvals": "documents",
  "/documents/search": "documents",
  "/crm": "crm",
  "/crm/contracts": "crm",
  "/crm/quotations": "crm",
  "/crm/complaints": "crm",
  "/warehouse": "warehouse",
  "/warehouse/items": "warehouse",
  "/warehouse/movements": "warehouse",
  "/warehouse/purchase-orders": "warehouse",
  "/warehouse/inventory": "warehouse",
  "/analytics": "analytics",
  "/alerts": "alerts",
  "/integrations": "integrations",
  "/notifications": "notifications",
  "/reports": "reports",
  "/settings": "settings",
  "/admin": "admin",
  "/admin/modules": "admin",
  "/admin/users": "admin",
  "/admin/roles": "admin",
  "/admin/audit-log": "admin",
  "/admin/tenants": "admin",
  "/admin/platform": "admin"
};
function normalizeRoute(route) {
  const withoutQuery = route.split("?", 1)[0]?.split("#", 1)[0] || "/";
  if (withoutQuery === "/") return "/";
  return `/${withoutQuery.split("/").filter(Boolean).join("/")}`;
}
function getModuleForRoute(route) {
  const normalized = normalizeRoute(route);
  const match = Object.keys(ROUTE_MODULE_MAP).sort((a, b) => b.length - a.length).find((candidate) => normalized === candidate || candidate !== "/" && normalized.startsWith(`${candidate}/`));
  return match ? ROUTE_MODULE_MAP[match] : "unknown";
}
async function getUserPermissions(role, tenantId = "default") {
  if (role === "admin") return [...RBAC_MODULES];
  const db = await getDb();
  if (!db) return [];
  const rows = await db.select().from(rolePermissions).where(and2(eq3(rolePermissions.roleName, role), eq3(rolePermissions.tenantId, tenantId))).limit(1);
  if (rows.length === 0 || !Array.isArray(rows[0].permissions)) return [];
  return rows[0].permissions.filter(
    (permission) => typeof permission === "string" && RBAC_MODULE_SET.has(permission)
  );
}
function hasPermission(permissions, module) {
  return RBAC_MODULE_SET.has(module) && permissions.includes(module);
}
function hasAnyPermission(permissions, requiredPermissions) {
  return requiredPermissions.length === 0 || requiredPermissions.some((permission) => hasPermission(permissions, permission));
}
async function checkRouteAccess(role, route, tenantId = "default") {
  const module = getModuleForRoute(route);
  if (module === "unknown") return false;
  const permissions = await getUserPermissions(role, tenantId);
  return hasPermission(permissions, module);
}

// server/auth/enterpriseAccess.ts
var ALL_MODULES = [...MODULE_CODES];
async function assertEnterpriseAccess(user, moduleCode, requiredPermissions) {
  const db = await getDb();
  if (!db) {
    return {
      tenantId: 1,
      enabledModules: ALL_MODULES,
      permissions: ["*"]
    };
  }
  const tenantId = resolveTenantId(user);
  const tenantRows = await db.select({ code: tenants.code, settings: tenants.settings, status: tenants.status }).from(tenants).where(eq4(tenants.id, tenantId)).limit(1);
  const tenant = tenantRows[0];
  if (!tenant || tenant.status !== "active") {
    throw new TRPCError3({
      code: "FORBIDDEN",
      message: "\u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629 \u0628\u0627\u0644\u062C\u0644\u0633\u0629 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629 \u0623\u0648 \u063A\u064A\u0631 \u0646\u0634\u0637\u0629"
    });
  }
  const enabledModules = resolveEnabledModules(tenant.settings, tenant.code);
  if (!isModuleEnabled(enabledModules, moduleCode)) {
    throw new TRPCError3({
      code: "FORBIDDEN",
      message: "\u0647\u0630\u0647 \u0627\u0644\u062D\u0632\u0645\u0629 \u063A\u064A\u0631 \u0645\u0641\u0639\u0644\u0629 \u0644\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u062D\u0627\u0644\u064A\u0629"
    });
  }
  const permissions = await getUserPermissions(user.role, user.tenantId || "default");
  const required = typeof requiredPermissions === "string" ? [requiredPermissions] : [...requiredPermissions];
  const allowed = hasAnyPermission(permissions, required);
  if (!allowed) {
    throw new TRPCError3({
      code: "FORBIDDEN",
      message: "\u0644\u0627 \u064A\u0645\u0644\u0643 \u0627\u0644\u062D\u0633\u0627\u0628 \u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0629 \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629 \u0644\u0647\u0630\u0647 \u0627\u0644\u0639\u0645\u0644\u064A\u0629"
    });
  }
  return { tenantId, enabledModules, permissions };
}

// server/_core/trpc.ts
var t = initTRPC.context().create({
  transformer: superjson
});
var router = t.router;
var publicProcedure = t.procedure;
var requireUser = t.middleware(async (opts) => {
  const { ctx, next } = opts;
  if (!ctx.user) {
    throw new TRPCError4({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user
    }
  });
});
var protectedProcedure = t.procedure.use(requireUser);
function enterpriseProcedure(moduleCode, requiredPermissions) {
  return t.procedure.use(
    t.middleware(async ({ ctx, next }) => {
      if (!ctx.user) {
        throw new TRPCError4({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
      }
      const enterpriseAccess = await assertEnterpriseAccess(
        ctx.user,
        moduleCode,
        requiredPermissions
      );
      return next({
        ctx: {
          ...ctx,
          user: ctx.user,
          enterpriseAccess
        }
      });
    })
  );
}
var adminProcedure = t.procedure.use(
  t.middleware(async (opts) => {
    const { ctx, next } = opts;
    if (!ctx.user || ctx.user.role !== "admin") {
      throw new TRPCError4({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return next({
      ctx: {
        ...ctx,
        user: ctx.user
      }
    });
  })
);
var platformOwnerProcedure = t.procedure.use(
  t.middleware(async ({ ctx, next }) => {
    if (!ctx.user || ctx.user.role !== "admin" || ctx.user.tenantId?.trim() !== "default") {
      throw new TRPCError4({
        code: "FORBIDDEN",
        message: "\u0647\u0630\u0627 \u0627\u0644\u0625\u062C\u0631\u0627\u0621 \u0645\u062E\u0635\u0635 \u0644\u0645\u0627\u0644\u0643 \u0627\u0644\u0645\u0646\u0635\u0629"
      });
    }
    return next({
      ctx: {
        ...ctx,
        user: ctx.user
      }
    });
  })
);
function enterpriseAdminProcedure(moduleCode, requiredPermissions) {
  return t.procedure.use(
    t.middleware(async ({ ctx, next }) => {
      if (!ctx.user || ctx.user.role !== "admin") {
        throw new TRPCError4({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
      }
      const enterpriseAccess = await assertEnterpriseAccess(
        ctx.user,
        moduleCode,
        requiredPermissions
      );
      return next({
        ctx: {
          ...ctx,
          user: ctx.user,
          enterpriseAccess
        }
      });
    })
  );
}

// server/_core/systemRouter.ts
var systemRouter = router({
  health: publicProcedure.input(
    z.object({
      timestamp: z.number().min(0, "timestamp cannot be negative")
    })
  ).query(() => ({
    ok: true
  })),
  notifyOwner: adminProcedure.input(
    z.object({
      title: z.string().min(1, "title is required"),
      content: z.string().min(1, "content is required")
    })
  ).mutation(async ({ input }) => {
    const delivered = await notifyOwner(input);
    return {
      success: delivered
    };
  })
});

// server/routers/vehicles.ts
init_schema();
import { z as z2 } from "zod";
import { and as and3, eq as eq5, sql } from "drizzle-orm";
var fleetProcedure = enterpriseProcedure("logistics", "fleet");
var fleetAdminProcedure = enterpriseAdminProcedure("logistics", "fleet");
var vehiclesRouter = router({
  list: fleetProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(vehicles).where(eq5(vehicles.tenantId, tenantId));
  }),
  get: fleetProcedure.input(z2.object({ id: z2.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(vehicles).where(and3(eq5(vehicles.id, input.id), eq5(vehicles.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),
  create: fleetProcedure.input(z2.object({
    plateNumber: z2.string().trim().min(1).max(20),
    vehicleType: z2.string().trim().min(1).max(50),
    plateType: z2.string().trim().max(20).optional(),
    make: z2.string().trim().max(50).optional(),
    model: z2.string().trim().max(50).optional(),
    year: z2.number().int().min(1950).max(2100).optional(),
    color: z2.string().trim().max(30).optional(),
    vin: z2.string().trim().max(50).optional(),
    fuelType: z2.string().trim().max(20).optional(),
    tankCapacityLiters: z2.number().nonnegative().optional(),
    maxPayloadKg: z2.number().nonnegative().optional(),
    isOwned: z2.boolean().optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const result = await db.insert(vehicles).values({ ...input, tenantId });
    return { id: result[0].insertId };
  }),
  update: fleetProcedure.input(z2.object({
    id: z2.number().int().positive(),
    plateNumber: z2.string().trim().min(1).max(20).optional(),
    vehicleType: z2.string().trim().min(1).max(50).optional(),
    status: z2.enum(["active", "maintenance", "inactive", "decommissioned"]).optional(),
    make: z2.string().trim().max(50).optional(),
    model: z2.string().trim().max(50).optional(),
    year: z2.number().int().min(1950).max(2100).optional(),
    color: z2.string().trim().max(30).optional(),
    currentLat: z2.number().min(-90).max(90).optional(),
    currentLng: z2.number().min(-180).max(180).optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const { id, ...data } = input;
    await db.update(vehicles).set(data).where(and3(eq5(vehicles.id, id), eq5(vehicles.tenantId, tenantId)));
    return { success: true };
  }),
  delete: fleetAdminProcedure.input(z2.object({ id: z2.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    await db.update(vehicles).set({ status: "decommissioned" }).where(and3(eq5(vehicles.id, input.id), eq5(vehicles.tenantId, tenantId)));
    return { success: true };
  }),
  stats: fleetProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, active: 0, maintenance: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({ status: vehicles.status, count: sql`count(*)` }).from(vehicles).where(eq5(vehicles.tenantId, tenantId)).groupBy(vehicles.status);
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const active = Number(rows.find((row) => row.status === "active")?.count ?? 0);
    const maintenance = Number(rows.find((row) => row.status === "maintenance")?.count ?? 0);
    return { total, active, maintenance };
  })
});

// server/routers/drivers.ts
init_schema();
import { z as z3 } from "zod";
import { TRPCError as TRPCError5 } from "@trpc/server";
import { and as and4, eq as eq6, sql as sql2 } from "drizzle-orm";
var fleetProcedure2 = enterpriseProcedure("logistics", "fleet");
async function assertVehicleInTenant(db, tenantId, vehicleId) {
  const rows = await db.select({ id: vehicles.id }).from(vehicles).where(and4(eq6(vehicles.id, vehicleId), eq6(vehicles.tenantId, tenantId))).limit(1);
  if (!rows[0]) {
    throw new TRPCError5({
      code: "BAD_REQUEST",
      message: "\u0627\u0644\u0645\u0631\u0643\u0628\u0629 \u0627\u0644\u0645\u062D\u062F\u062F\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u062D\u0627\u0644\u064A\u0629"
    });
  }
}
var driversRouter = router({
  list: fleetProcedure2.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(drivers).where(eq6(drivers.tenantId, tenantId));
  }),
  get: fleetProcedure2.input(z3.object({ id: z3.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(drivers).where(and4(eq6(drivers.id, input.id), eq6(drivers.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),
  create: fleetProcedure2.input(z3.object({
    name: z3.string().trim().min(1).max(255),
    phone: z3.string().trim().min(1).max(20),
    nationalId: z3.string().trim().max(20).optional(),
    email: z3.string().trim().email().max(255).optional(),
    licenseType: z3.string().trim().max(50).optional(),
    licenseNumber: z3.string().trim().max(50).optional(),
    assignedVehicleId: z3.number().int().positive().optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    if (input.assignedVehicleId) {
      await assertVehicleInTenant(db, tenantId, input.assignedVehicleId);
    }
    const result = await db.insert(drivers).values({ ...input, tenantId });
    return { id: result[0].insertId };
  }),
  update: fleetProcedure2.input(z3.object({
    id: z3.number().int().positive(),
    name: z3.string().trim().min(1).max(255).optional(),
    phone: z3.string().trim().min(1).max(20).optional(),
    status: z3.enum(["available", "on_trip", "off_duty", "suspended"]).optional(),
    assignedVehicleId: z3.number().int().positive().nullable().optional(),
    currentLat: z3.number().min(-90).max(90).optional(),
    currentLng: z3.number().min(-180).max(180).optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const { id, ...data } = input;
    if (data.assignedVehicleId) {
      await assertVehicleInTenant(db, tenantId, data.assignedVehicleId);
    }
    await db.update(drivers).set(data).where(and4(eq6(drivers.id, id), eq6(drivers.tenantId, tenantId)));
    return { success: true };
  }),
  stats: fleetProcedure2.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, available: 0, onTrip: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({ status: drivers.status, count: sql2`count(*)` }).from(drivers).where(eq6(drivers.tenantId, tenantId)).groupBy(drivers.status);
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const available = Number(rows.find((row) => row.status === "available")?.count ?? 0);
    const onTrip = Number(rows.find((row) => row.status === "on_trip")?.count ?? 0);
    return { total, available, onTrip };
  })
});

// server/routers/customers.ts
init_schema();
import { z as z4 } from "zod";
import { and as and5, eq as eq7, sql as sql3 } from "drizzle-orm";
var crmProcedure = enterpriseProcedure("crm", "crm");
var logisticsProcedure = enterpriseProcedure("logistics", "fleet");
var customersRouter = router({
  list: crmProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(customers).where(eq7(customers.tenantId, tenantId));
  }),
  /** Minimal active-customer projection used by shipment creation. */
  shipmentOptions: logisticsProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select({ id: customers.id, name: customers.name }).from(customers).where(and5(eq7(customers.tenantId, tenantId), eq7(customers.status, "active")));
  }),
  get: crmProcedure.input(z4.object({ id: z4.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(customers).where(and5(eq7(customers.id, input.id), eq7(customers.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),
  create: crmProcedure.input(z4.object({
    name: z4.string().trim().min(1).max(255),
    commercialRegNo: z4.string().trim().max(20).optional(),
    vatNumber: z4.string().trim().max(20).optional(),
    contactName: z4.string().trim().max(255).optional(),
    phone: z4.string().trim().max(20).optional(),
    email: z4.string().trim().email().max(320).optional(),
    city: z4.string().trim().max(100).optional(),
    address: z4.string().trim().max(2e3).optional(),
    creditLimit: z4.number().nonnegative().optional(),
    paymentTermsDays: z4.number().int().min(0).max(3650).optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const result = await db.insert(customers).values({ ...input, tenantId });
    return { id: result[0].insertId };
  }),
  update: crmProcedure.input(z4.object({
    id: z4.number().int().positive(),
    name: z4.string().trim().min(1).max(255).optional(),
    phone: z4.string().trim().max(20).optional(),
    email: z4.string().trim().email().max(320).optional(),
    status: z4.enum(["active", "inactive", "blocked"]).optional(),
    creditLimit: z4.number().nonnegative().optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const { id, ...data } = input;
    await db.update(customers).set(data).where(and5(eq7(customers.id, id), eq7(customers.tenantId, tenantId)));
    return { success: true };
  }),
  stats: crmProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, active: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const [totalRow] = await db.select({ count: sql3`count(*)` }).from(customers).where(eq7(customers.tenantId, tenantId));
    const [activeRow] = await db.select({ count: sql3`count(*)` }).from(customers).where(and5(eq7(customers.tenantId, tenantId), eq7(customers.status, "active")));
    return {
      total: Number(totalRow?.count ?? 0),
      active: Number(activeRow?.count ?? 0)
    };
  })
});

// server/routers/shipments.ts
init_schema();
import { z as z5 } from "zod";
import { TRPCError as TRPCError6 } from "@trpc/server";
import { and as and6, desc, eq as eq8, sql as sql4 } from "drizzle-orm";
import { nanoid } from "nanoid";
var fleetProcedure3 = enterpriseProcedure("logistics", "fleet");
var shipmentStatus = z5.enum([
  "draft",
  "pending_approval",
  "approved",
  "assigned",
  "in_transit",
  "delivered",
  "pod_confirmed",
  "invoiced",
  "closed",
  "cancelled"
]);
var ALLOWED_TRANSITIONS = {
  draft: ["pending_approval", "cancelled"],
  pending_approval: ["approved", "cancelled"],
  approved: ["assigned", "cancelled"],
  assigned: ["in_transit", "cancelled"],
  in_transit: ["delivered", "cancelled"],
  delivered: ["pod_confirmed"],
  pod_confirmed: ["invoiced"],
  invoiced: ["closed"],
  closed: [],
  cancelled: []
};
var shipmentsRouter = router({
  list: fleetProcedure3.input(z5.object({
    status: shipmentStatus.optional(),
    limit: z5.number().int().min(1).max(200).default(50)
  }).optional()).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    const conditions = [eq8(shipments.tenantId, tenantId)];
    if (input?.status) conditions.push(eq8(shipments.status, input.status));
    return db.select().from(shipments).where(and6(...conditions)).orderBy(desc(shipments.createdAt)).limit(input?.limit ?? 50);
  }),
  get: fleetProcedure3.input(z5.object({ id: z5.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(shipments).where(and6(eq8(shipments.id, input.id), eq8(shipments.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),
  create: fleetProcedure3.input(z5.object({
    customerId: z5.number().int().positive(),
    originCity: z5.string().trim().min(1).max(100),
    originAddress: z5.string().trim().max(2e3).optional(),
    originLat: z5.number().min(-90).max(90).optional(),
    originLng: z5.number().min(-180).max(180).optional(),
    destinationCity: z5.string().trim().min(1).max(100),
    destinationAddress: z5.string().trim().max(2e3).optional(),
    destinationLat: z5.number().min(-90).max(90).optional(),
    destinationLng: z5.number().min(-180).max(180).optional(),
    cargoType: z5.string().trim().max(100).optional(),
    cargoDescription: z5.string().trim().max(5e3).optional(),
    weightKg: z5.number().nonnegative().optional(),
    piecesCount: z5.number().int().nonnegative().optional(),
    declaredValue: z5.number().nonnegative().optional(),
    price: z5.number().nonnegative().optional(),
    notes: z5.string().trim().max(5e3).optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const customerRows = await db.select({ id: customers.id, status: customers.status }).from(customers).where(and6(eq8(customers.id, input.customerId), eq8(customers.tenantId, tenantId))).limit(1);
    const customer = customerRows[0];
    if (!customer || customer.status !== "active") {
      throw new TRPCError6({
        code: "BAD_REQUEST",
        message: "\u0627\u0644\u0639\u0645\u064A\u0644 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F \u0623\u0648 \u063A\u064A\u0631 \u0646\u0634\u0637 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u062D\u0627\u0644\u064A\u0629"
      });
    }
    const shipmentNumber = `SHP-${nanoid(8).toUpperCase()}`;
    const result = await db.insert(shipments).values({
      ...input,
      tenantId,
      shipmentNumber,
      insuranceActive: false,
      insurancePolicyRef: null
    });
    return {
      id: result[0].insertId,
      shipmentNumber,
      insuranceActive: false
    };
  }),
  updateStatus: fleetProcedure3.input(z5.object({
    id: z5.number().int().positive(),
    status: shipmentStatus
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({ status: shipments.status }).from(shipments).where(and6(eq8(shipments.id, input.id), eq8(shipments.tenantId, tenantId))).limit(1);
    const currentStatus = rows[0]?.status;
    if (!currentStatus) {
      throw new TRPCError6({ code: "NOT_FOUND", message: "\u0627\u0644\u0634\u062D\u0646\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629" });
    }
    if (!ALLOWED_TRANSITIONS[currentStatus].includes(input.status)) {
      throw new TRPCError6({
        code: "CONFLICT",
        message: `\u0627\u0644\u0627\u0646\u062A\u0642\u0627\u0644 \u0645\u0646 ${currentStatus} \u0625\u0644\u0649 ${input.status} \u063A\u064A\u0631 \u0645\u0633\u0645\u0648\u062D`
      });
    }
    await db.update(shipments).set({ status: input.status }).where(and6(eq8(shipments.id, input.id), eq8(shipments.tenantId, tenantId)));
    return { success: true, previousStatus: currentStatus, status: input.status };
  }),
  stats: fleetProcedure3.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, inTransit: 0, delivered: 0, pending: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({ status: shipments.status, count: sql4`count(*)` }).from(shipments).where(eq8(shipments.tenantId, tenantId)).groupBy(shipments.status);
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const inTransit = Number(rows.find((row) => row.status === "in_transit")?.count ?? 0);
    const delivered = Number(rows.find((row) => row.status === "delivered")?.count ?? 0);
    const pending = Number(rows.find((row) => row.status === "pending_approval")?.count ?? 0);
    return { total, inTransit, delivered, pending };
  })
});

// server/routers/trips.ts
init_schema();
import { z as z6 } from "zod";
import { TRPCError as TRPCError7 } from "@trpc/server";
import { and as and7, asc, desc as desc2, eq as eq9, sql as sql5 } from "drizzle-orm";
import { nanoid as nanoid2 } from "nanoid";
var fleetProcedure4 = enterpriseProcedure("logistics", "fleet");
var trackingProcedure = enterpriseProcedure("logistics", "tracking");
var tripStatus = z6.enum(["planned", "in_progress", "completed", "cancelled"]);
var ALLOWED_TRANSITIONS2 = {
  planned: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: []
};
async function assertTripInTenant(db, tenantId, tripId) {
  const rows = await db.select({ id: trips.id, status: trips.status }).from(trips).where(and7(eq9(trips.id, tripId), eq9(trips.tenantId, tenantId))).limit(1);
  if (!rows[0]) {
    throw new TRPCError7({ code: "NOT_FOUND", message: "\u0627\u0644\u0631\u062D\u0644\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u062D\u0627\u0644\u064A\u0629" });
  }
  return rows[0];
}
var tripsRouter = router({
  list: fleetProcedure4.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(trips).where(eq9(trips.tenantId, tenantId)).orderBy(desc2(trips.createdAt));
  }),
  get: fleetProcedure4.input(z6.object({ id: z6.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(trips).where(and7(eq9(trips.id, input.id), eq9(trips.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),
  create: fleetProcedure4.input(z6.object({
    vehicleId: z6.number().int().positive(),
    driverId: z6.number().int().positive(),
    originName: z6.string().trim().max(255).optional(),
    originLat: z6.number().min(-90).max(90).optional(),
    originLng: z6.number().min(-180).max(180).optional(),
    destinationName: z6.string().trim().max(255).optional(),
    destinationLat: z6.number().min(-90).max(90).optional(),
    destinationLng: z6.number().min(-180).max(180).optional(),
    plannedStart: z6.date().optional(),
    plannedEnd: z6.date().optional(),
    notes: z6.string().trim().max(5e3).optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const [vehicleRows, driverRows] = await Promise.all([
      db.select({ id: vehicles.id, status: vehicles.status }).from(vehicles).where(and7(eq9(vehicles.id, input.vehicleId), eq9(vehicles.tenantId, tenantId))).limit(1),
      db.select({
        id: drivers.id,
        status: drivers.status,
        assignedVehicleId: drivers.assignedVehicleId
      }).from(drivers).where(and7(eq9(drivers.id, input.driverId), eq9(drivers.tenantId, tenantId))).limit(1)
    ]);
    const vehicle = vehicleRows[0];
    const driver = driverRows[0];
    if (!vehicle || vehicle.status !== "active") {
      throw new TRPCError7({
        code: "BAD_REQUEST",
        message: "\u0627\u0644\u0645\u0631\u0643\u0628\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629 \u0623\u0648 \u063A\u064A\u0631 \u0646\u0634\u0637\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u062D\u0627\u0644\u064A\u0629"
      });
    }
    if (!driver || driver.status === "suspended") {
      throw new TRPCError7({
        code: "BAD_REQUEST",
        message: "\u0627\u0644\u0633\u0627\u0626\u0642 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F \u0623\u0648 \u0645\u0648\u0642\u0648\u0641 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u062D\u0627\u0644\u064A\u0629"
      });
    }
    if (driver.assignedVehicleId && driver.assignedVehicleId !== vehicle.id) {
      throw new TRPCError7({
        code: "CONFLICT",
        message: "\u0627\u0644\u0633\u0627\u0626\u0642 \u0645\u0631\u062A\u0628\u0637 \u0628\u0645\u0631\u0643\u0628\u0629 \u0623\u062E\u0631\u0649 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0624\u0633\u0633\u0629"
      });
    }
    if (input.plannedStart && input.plannedEnd && input.plannedEnd <= input.plannedStart) {
      throw new TRPCError7({
        code: "BAD_REQUEST",
        message: "\u0648\u0642\u062A \u0646\u0647\u0627\u064A\u0629 \u0627\u0644\u0631\u062D\u0644\u0629 \u064A\u062C\u0628 \u0623\u0646 \u064A\u0643\u0648\u0646 \u0628\u0639\u062F \u0648\u0642\u062A \u0627\u0644\u0628\u062F\u0627\u064A\u0629"
      });
    }
    const tripNumber = `TRP-${nanoid2(8).toUpperCase()}`;
    const result = await db.insert(trips).values({ ...input, tenantId, tripNumber });
    return { id: result[0].insertId, tripNumber };
  }),
  updateStatus: fleetProcedure4.input(z6.object({
    id: z6.number().int().positive(),
    status: tripStatus
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const trip = await assertTripInTenant(db, tenantId, input.id);
    if (!ALLOWED_TRANSITIONS2[trip.status].includes(input.status)) {
      throw new TRPCError7({
        code: "CONFLICT",
        message: `\u0627\u0644\u0627\u0646\u062A\u0642\u0627\u0644 \u0645\u0646 ${trip.status} \u0625\u0644\u0649 ${input.status} \u063A\u064A\u0631 \u0645\u0633\u0645\u0648\u062D`
      });
    }
    const updateData = { status: input.status };
    if (input.status === "in_progress") updateData.actualStart = /* @__PURE__ */ new Date();
    if (input.status === "completed") updateData.actualEnd = /* @__PURE__ */ new Date();
    await db.update(trips).set(updateData).where(and7(eq9(trips.id, input.id), eq9(trips.tenantId, tenantId)));
    return { success: true, previousStatus: trip.status, status: input.status };
  }),
  addTrackingPoint: trackingProcedure.input(z6.object({
    tripId: z6.number().int().positive(),
    lat: z6.number().min(-90).max(90),
    lng: z6.number().min(-180).max(180),
    speedKmh: z6.number().nonnegative().max(400).optional(),
    heading: z6.number().min(0).max(360).optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    await assertTripInTenant(db, tenantId, input.tripId);
    await db.insert(tripTracking).values(input);
    return { success: true };
  }),
  getTracking: trackingProcedure.input(z6.object({ tripId: z6.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    await assertTripInTenant(db, tenantId, input.tripId);
    return db.select().from(tripTracking).where(eq9(tripTracking.tripId, input.tripId)).orderBy(asc(tripTracking.timestamp));
  }),
  stats: fleetProcedure4.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, inProgress: 0, completed: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({ status: trips.status, count: sql5`count(*)` }).from(trips).where(eq9(trips.tenantId, tenantId)).groupBy(trips.status);
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const inProgress = Number(rows.find((row) => row.status === "in_progress")?.count ?? 0);
    const completed = Number(rows.find((row) => row.status === "completed")?.count ?? 0);
    return { total, inProgress, completed };
  })
});

// server/routers/locations.ts
init_schema();
import { z as z7 } from "zod";
import { and as and8, eq as eq10 } from "drizzle-orm";
var locationsProcedure = enterpriseProcedure("locations", "locations");
var locationType = z7.enum(["branch", "warehouse", "factory", "farm", "store", "checkpoint"]);
var TYPE_ACCESS = {
  factory: { module: "manufacturing", permission: "manufacturing" },
  farm: { module: "agriculture", permission: "agriculture" },
  store: { module: "retail", permission: "retail" }
};
var locationsRouter = router({
  list: locationsProcedure.input(z7.object({ type: locationType.optional() }).optional()).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    const conditions = [eq10(locations.tenantId, tenantId)];
    if (input?.type) conditions.push(eq10(locations.type, input.type));
    return db.select().from(locations).where(and8(...conditions));
  }),
  get: locationsProcedure.input(z7.object({ id: z7.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(locations).where(and8(eq10(locations.id, input.id), eq10(locations.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),
  create: locationsProcedure.input(z7.object({
    name: z7.string().trim().min(1).max(255),
    type: locationType,
    code: z7.string().trim().max(50).optional(),
    city: z7.string().trim().max(100).optional(),
    address: z7.string().trim().max(2e3).optional(),
    lat: z7.number().min(-90).max(90).optional(),
    lng: z7.number().min(-180).max(180).optional(),
    radius: z7.number().positive().max(1e5).optional(),
    capacity: z7.string().trim().max(100).optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const sectorAccess = TYPE_ACCESS[input.type];
    if (sectorAccess) {
      await assertEnterpriseAccess(ctx.user, sectorAccess.module, sectorAccess.permission);
    }
    const result = await db.insert(locations).values({ ...input, tenantId });
    return { id: result[0].insertId };
  }),
  update: locationsProcedure.input(z7.object({
    id: z7.number().int().positive(),
    name: z7.string().trim().min(1).max(255).optional(),
    city: z7.string().trim().max(100).optional(),
    address: z7.string().trim().max(2e3).optional(),
    lat: z7.number().min(-90).max(90).optional(),
    lng: z7.number().min(-180).max(180).optional(),
    status: z7.enum(["active", "inactive", "archived"]).optional()
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const { id, ...data } = input;
    await db.update(locations).set(data).where(and8(eq10(locations.id, id), eq10(locations.tenantId, tenantId)));
    return { success: true };
  })
});

// server/routers/dashboard.ts
init_schema();
import { and as and9, desc as desc3, eq as eq11, isNull, sql as sql6 } from "drizzle-orm";
var dashboardProcedure = enterpriseProcedure("dashboard", "dashboard");
var reportsProcedure = enterpriseProcedure("reports", "reports");
var fleetProcedure5 = enterpriseProcedure("logistics", "fleet");
function hasDomainPermission(permissions, permission) {
  return permissions.includes("*") || permissions.includes(permission);
}
async function buildPermittedSummary(db, tenantId, enabledModules, permissions) {
  const canViewFleet = enabledModules.includes("logistics") && hasDomainPermission(permissions, "fleet");
  const canViewCrm = hasDomainPermission(permissions, "crm");
  const canViewAccounting = hasDomainPermission(permissions, "accounting");
  const canViewLocations = hasDomainPermission(permissions, "locations");
  let vehicleCount = null;
  let driverCount = null;
  let shipmentCount = null;
  let tripCount = null;
  let customerCount = null;
  let invoiceCount = null;
  let locationCount = null;
  let invoicedTotal = null;
  if (canViewFleet) {
    const [vehicleRows, driverRows, shipmentRows, tripRows] = await Promise.all([
      db.select({ count: sql6`count(*)` }).from(vehicles).where(eq11(vehicles.tenantId, tenantId)),
      db.select({ count: sql6`count(*)` }).from(drivers).where(eq11(drivers.tenantId, tenantId)),
      db.select({ count: sql6`count(*)` }).from(shipments).where(eq11(shipments.tenantId, tenantId)),
      db.select({ count: sql6`count(*)` }).from(trips).where(eq11(trips.tenantId, tenantId))
    ]);
    vehicleCount = Number(vehicleRows[0]?.count ?? 0);
    driverCount = Number(driverRows[0]?.count ?? 0);
    shipmentCount = Number(shipmentRows[0]?.count ?? 0);
    tripCount = Number(tripRows[0]?.count ?? 0);
  }
  if (canViewCrm) {
    const customerRows = await db.select({ count: sql6`count(*)` }).from(customers).where(eq11(customers.tenantId, tenantId));
    customerCount = Number(customerRows[0]?.count ?? 0);
  }
  if (canViewAccounting) {
    const [invoiceRows, invoicedTotalRows] = await Promise.all([
      db.select({ count: sql6`count(*)` }).from(invoices).where(eq11(invoices.tenantId, tenantId)),
      db.select({ total: sql6`COALESCE(SUM(${invoices.total}), 0)` }).from(invoices).where(eq11(invoices.tenantId, tenantId))
    ]);
    invoiceCount = Number(invoiceRows[0]?.count ?? 0);
    invoicedTotal = Number(invoicedTotalRows[0]?.total ?? 0);
  }
  if (canViewLocations) {
    const locationRows = await db.select({ count: sql6`count(*)` }).from(locations).where(eq11(locations.tenantId, tenantId));
    locationCount = Number(locationRows[0]?.count ?? 0);
  }
  return {
    vehicles: vehicleCount,
    drivers: driverCount,
    shipments: shipmentCount,
    trips: tripCount,
    customers: customerCount,
    invoices: invoiceCount,
    locations: locationCount,
    invoicedTotal
  };
}
var dashboardRouter = router({
  /** Dashboard access opens the page; each KPI remains scoped to its domain permission. */
  kpis: dashboardProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return buildPermittedSummary(
      db,
      tenantId,
      ctx.enterpriseAccess.enabledModules,
      ctx.enterpriseAccess.permissions
    );
  }),
  /** Reports use their own permission instead of inheriting dashboard access. */
  reportSummary: reportsProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return buildPermittedSummary(
      db,
      tenantId,
      ctx.enterpriseAccess.enabledModules,
      ctx.enterpriseAccess.permissions
    );
  }),
  recentShipments: fleetProcedure5.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(shipments).where(eq11(shipments.tenantId, tenantId)).orderBy(desc3(shipments.createdAt)).limit(10);
  }),
  activeIncidents: fleetProcedure5.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(incidents).where(and9(eq11(incidents.tenantId, tenantId), isNull(incidents.resolvedAt))).orderBy(desc3(incidents.createdAt)).limit(5);
  })
});

// server/routers/modules.ts
import { TRPCError as TRPCError8 } from "@trpc/server";
import { eq as eq12 } from "drizzle-orm";
import { z as z8 } from "zod";
init_schema();
function asRecord2(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
    }
  }
  return {};
}
async function findTenantById(db, tenantId) {
  const rows = await db.select().from(tenants).where(eq12(tenants.id, tenantId)).limit(1);
  if (rows[0]) return rows[0];
  throw new TRPCError8({
    code: "NOT_FOUND",
    message: "\u0644\u0645 \u064A\u062A\u0645 \u0627\u0644\u0639\u062B\u0648\u0631 \u0639\u0644\u0649 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629"
  });
}
async function findTenantForUser(db, tenantRef) {
  const normalizedRef = tenantRef?.trim();
  if (!normalizedRef || normalizedRef === "default") {
    const rows = await db.select().from(tenants).where(eq12(tenants.code, "BURQ")).limit(1);
    if (rows[0]) return rows[0];
    throw new TRPCError8({
      code: "NOT_FOUND",
      message: "\u0644\u0645 \u064A\u062A\u0645 \u0627\u0644\u0639\u062B\u0648\u0631 \u0639\u0644\u0649 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A\u0629 \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629 \u0628\u0647\u0630\u0647 \u0627\u0644\u062C\u0644\u0633\u0629"
    });
  }
  if (!/^[1-9]\d*$/.test(normalizedRef)) {
    throw new TRPCError8({
      code: "FORBIDDEN",
      message: "\u0645\u0631\u062C\u0639 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0641\u064A \u0627\u0644\u062C\u0644\u0633\u0629 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D"
    });
  }
  const tenantId = Number(normalizedRef);
  if (!Number.isSafeInteger(tenantId)) {
    throw new TRPCError8({
      code: "FORBIDDEN",
      message: "\u0645\u0631\u062C\u0639 \u0627\u0644\u0645\u0624\u0633\u0633\u0629 \u0641\u064A \u0627\u0644\u062C\u0644\u0633\u0629 \u062E\u0627\u0631\u062C \u0627\u0644\u0646\u0637\u0627\u0642 \u0627\u0644\u0645\u0633\u0645\u0648\u062D"
    });
  }
  return findTenantById(db, tenantId);
}
function tenantSummary(tenant) {
  return {
    id: tenant.id,
    code: tenant.code,
    name: tenant.name,
    plan: tenant.plan,
    status: tenant.status,
    enabledModules: resolveEnabledModules(tenant.settings, tenant.code)
  };
}
function publicTenantConfiguration(tenant, access) {
  return {
    tenant: {
      id: tenant.id,
      code: tenant.code,
      name: tenant.name,
      plan: tenant.plan,
      status: tenant.status
    },
    enabledModules: resolveEnabledModules(tenant.settings, tenant.code),
    catalog: ENTERPRISE_MODULE_CATALOG,
    access
  };
}
async function accessForUser(role, tenantRef) {
  return {
    role,
    permissions: await getUserPermissions(role, tenantRef || "default")
  };
}
var modulesRouter = router({
  /** Returns the authoritative module configuration and RBAC context for the session. */
  current: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      return {
        tenant: {
          id: 1,
          code: "BURQ",
          name: "\u0628\u0631\u0642 \u063A\u064A\u062B \u0627\u0644\u0644\u0648\u062C\u0633\u062A\u064A\u0629",
          plan: "enterprise",
          status: "active"
        },
        enabledModules: ["admin", "dashboard", "logistics", "inventory", "accounting", "hr", "crm", "documents", "analytics", "monitoring", "projects", "retail", "settings", "integrations"],
        catalog: ENTERPRISE_MODULE_CATALOG,
        access: {
          role: ctx.user.role || "admin",
          permissions: ["*"]
        },
        isDemo: true
      };
    }
    const tenant = await findTenantForUser(db, ctx.user.tenantId);
    const access = await accessForUser(ctx.user.role, ctx.user.tenantId);
    return publicTenantConfiguration(tenant, access);
  }),
  /** Platform-owner view of tenant package status. No settings or secrets are exposed. */
  listTenants: platformOwnerProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError8({ code: "SERVICE_UNAVAILABLE", message: "\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629" });
    }
    const rows = await db.select().from(tenants);
    return rows.map(tenantSummary).sort((left, right) => left.name.localeCompare(right.name, "ar"));
  }),
  /** Admin-only package configuration for one explicitly selected tenant. */
  tenantConfig: platformOwnerProcedure.input(z8.object({ tenantId: z8.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError8({ code: "SERVICE_UNAVAILABLE", message: "\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629" });
    }
    const tenant = await findTenantById(db, input.tenantId);
    const access = await accessForUser(ctx.user.role, ctx.user.tenantId);
    return publicTenantConfiguration(tenant, access);
  }),
  /** Server-authoritative permission check used by route guards. */
  canAccessRoute: protectedProcedure.input(z8.object({ route: z8.string().min(1).max(512) })).query(async ({ ctx, input }) => {
    const module = getModuleForRoute(input.route);
    const db = await getDb();
    if (!db) {
      return { allowed: true, module };
    }
    const allowed = await checkRouteAccess(
      ctx.user.role,
      input.route,
      ctx.user.tenantId || "default"
    );
    return { allowed, module };
  }),
  /**
   * Admin-only update. Core ERP modules are always retained; only sector/service packages
   * can effectively be enabled or disabled. Existing tenant settings are preserved.
   */
  setEnabledModules: platformOwnerProcedure.input(z8.object({
    tenantId: z8.number().int().positive().optional(),
    enabledModules: z8.array(z8.enum(MODULE_CODES)).max(MODULE_CODES.length)
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError8({ code: "SERVICE_UNAVAILABLE", message: "\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629" });
    }
    const tenant = input.tenantId ? await findTenantById(db, input.tenantId) : await findTenantForUser(db, ctx.user.tenantId);
    const currentSettings = asRecord2(tenant.settings);
    const enterpriseSettings = asRecord2(currentSettings.enterprise);
    const previousModules = resolveEnabledModules(tenant.settings, tenant.code);
    const enabledModules = normalizeEnabledModules(input.enabledModules);
    const nextSettings = {
      ...currentSettings,
      enterprise: {
        ...enterpriseSettings,
        enabledModules,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedBy: ctx.user.id
      }
    };
    await db.update(tenants).set({ settings: nextSettings }).where(eq12(tenants.id, tenant.id));
    await db.insert(auditLogs).values({
      userId: ctx.user.id,
      tenantId: String(tenant.id),
      action: "tenant_modules_updated",
      entityType: "tenant",
      entityId: String(tenant.id),
      metadata: {
        tenantCode: tenant.code,
        previousModules,
        enabledModules,
        actorTenantId: ctx.user.tenantId
      },
      auditStatus: "success"
    });
    const access = await accessForUser(ctx.user.role, ctx.user.tenantId);
    return {
      ...publicTenantConfiguration({ ...tenant, settings: nextSettings }, access),
      success: true
    };
  })
});

// server/routers.ts
var appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true };
    })
  }),
  modules: modulesRouter,
  vehicles: vehiclesRouter,
  drivers: driversRouter,
  customers: customersRouter,
  shipments: shipmentsRouter,
  trips: tripsRouter,
  locations: locationsRouter,
  dashboard: dashboardRouter
});

// server/_core/context.ts
init_schema();
import { eq as eq13 } from "drizzle-orm";
async function createContext(opts) {
  let user = null;
  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch {
    user = null;
  }
  if (!user) {
    const authHeader = opts.req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      try {
        const decoded = JSON.parse(Buffer.from(token, "base64").toString("utf8"));
        if (decoded?.email && decoded?.role && decoded?.exp && decoded.exp > Date.now()) {
          user = {
            id: 1,
            email: decoded.email,
            name: decoded.name || "Demo User",
            role: decoded.role === "admin" || decoded.role === "owner" ? "admin" : "user",
            status: "active",
            openId: null,
            createdAt: /* @__PURE__ */ new Date(),
            updatedAt: /* @__PURE__ */ new Date()
          };
        }
      } catch {
      }
      if (!user) {
        try {
          const payload = await verifyAccessToken(token);
          if (payload) {
            const db = await getDb();
            if (db) {
              const rows = await db.select().from(users).where(eq13(users.id, payload.userId)).limit(1);
              if (rows[0]) user = rows[0];
            }
          }
        } catch {
        }
      }
    }
  }
  if (!user) {
    const cookieToken = opts.req.cookies?.["hrb_session"];
    if (cookieToken) {
      try {
        const decoded = JSON.parse(Buffer.from(cookieToken, "base64").toString("utf8"));
        if (decoded?.email && decoded?.exp && decoded.exp > Date.now()) {
          user = {
            id: 1,
            email: decoded.email,
            name: decoded.name || "Demo User",
            role: "admin",
            status: "active",
            openId: null,
            createdAt: /* @__PURE__ */ new Date(),
            updatedAt: /* @__PURE__ */ new Date()
          };
        }
      } catch {
      }
    }
  }
  return {
    req: opts.req,
    res: opts.res,
    user
  };
}

// server/_core/vite.ts
import express from "express";
import fs from "fs";
import { nanoid as nanoid3 } from "nanoid";
import path2 from "path";
import { createServer as createViteServer } from "vite";

// vite.config.ts
import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";
var plugins = [react(), tailwindcss(), jsxLocPlugin()];
var vite_config_default = defineConfig({
  plugins,
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets")
    }
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true
  },
  server: {
    host: true,
    allowedHosts: ["localhost", "127.0.0.1"],
    fs: {
      strict: true,
      deny: ["**/.*"]
    }
  }
});

// server/_core/vite.ts
async function setupVite(app, server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true
  };
  const vite = await createViteServer({
    ...vite_config_default,
    configFile: false,
    server: serverOptions,
    appType: "custom"
  });
  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    try {
      const clientTemplate = path2.resolve(
        import.meta.dirname,
        "../..",
        "client",
        "index.html"
      );
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid3()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e);
      next(e);
    }
  });
}
function serveStatic(app) {
  const distPath = process.env.NODE_ENV === "development" ? path2.resolve(import.meta.dirname, "../..", "dist", "public") : path2.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }
  app.use(express.static(distPath));
  app.use("*", (_req, res) => {
    res.sendFile(path2.resolve(distPath, "index.html"));
  });
}

// server/auth/router.ts
import { Router } from "express";
import crypto4 from "crypto";
import { eq as eq15, and as and11 } from "drizzle-orm";
init_schema();

// server/auth/otp.ts
import crypto2 from "crypto";
import { and as and10, desc as desc4, eq as eq14, gt as gt2 } from "drizzle-orm";
init_schema();
var OTP_EXPIRY_MINUTES = 5;
var MAX_ATTEMPTS = 5;
var RATE_LIMIT_WINDOW_MS = 6e4;
var IP_RATE_LIMIT_WINDOW_MS = 3e5;
var IP_MAX_REQUESTS = 10;
var ipRequestCounts = /* @__PURE__ */ new Map();
function checkIpRateLimit(ip) {
  if (!ip) return true;
  const now = Date.now();
  const entry = ipRequestCounts.get(ip);
  if (!entry || now > entry.resetAt) {
    ipRequestCounts.set(ip, { count: 1, resetAt: now + IP_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= IP_MAX_REQUESTS) return false;
  entry.count++;
  return true;
}
function hmacCode(code) {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters");
  }
  return crypto2.createHmac("sha256", secret).update(code).digest("hex");
}
function generateOtp() {
  return crypto2.randomInt(1e5, 999999).toString();
}
async function requestOtp(email, purpose, ipAddress) {
  const db = await getDb();
  if (!db) return { success: false, message: "Database unavailable" };
  if (ipAddress && !checkIpRateLimit(ipAddress)) {
    await db.insert(auditLogs).values({
      action: "otp_ip_rate_limited",
      entityType: "otp",
      ipAddress,
      metadata: { email, purpose },
      auditStatus: "blocked"
    });
    return { success: false, message: "\u062A\u0645 \u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0627\u062D\u0642\u0627\u064B" };
  }
  const recentOtp = await db.select().from(otpCodes).where(
    and10(
      eq14(otpCodes.email, email),
      gt2(otpCodes.createdAt, new Date(Date.now() - RATE_LIMIT_WINDOW_MS))
    )
  ).limit(1);
  if (recentOtp.length > 0) {
    return { success: false, message: "\u064A\u0631\u062C\u0649 \u0627\u0644\u0627\u0646\u062A\u0638\u0627\u0631 60 \u062B\u0627\u0646\u064A\u0629 \u0642\u0628\u0644 \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0625\u0631\u0633\u0627\u0644" };
  }
  await db.update(otpCodes).set({ used: true }).where(and10(eq14(otpCodes.email, email), eq14(otpCodes.used, false)));
  const code = generateOtp();
  const codeHash = hmacCode(code);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1e3);
  await db.insert(otpCodes).values({
    email,
    codeHash,
    purpose,
    expiresAt,
    ipAddress: ipAddress || null,
    attempts: 0,
    maxAttempts: MAX_ATTEMPTS,
    used: false
  });
  const sent = await sendOtpEmail(email, code);
  await db.insert(auditLogs).values({
    action: "otp_requested",
    entityType: "otp",
    ipAddress,
    metadata: { email, purpose, sent },
    auditStatus: sent ? "success" : "failure"
  });
  if (!sent) {
    await db.update(otpCodes).set({ used: true }).where(eq14(otpCodes.codeHash, codeHash));
    return {
      success: false,
      message: "\u062A\u0639\u0630\u0631 \u0625\u0631\u0633\u0627\u0644 \u0631\u0645\u0632 \u0627\u0644\u062A\u062D\u0642\u0642. \u062A\u062D\u0642\u0642 \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0628\u0631\u064A\u062F \u062B\u0645 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629"
    };
  }
  return { success: true, message: "\u062A\u0645 \u0625\u0631\u0633\u0627\u0644 \u0631\u0645\u0632 \u0627\u0644\u062A\u062D\u0642\u0642 \u0625\u0644\u0649 \u0628\u0631\u064A\u062F\u0643 \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A" };
}
async function verifyOtp(email, code, purpose, ipAddress) {
  const db = await getDb();
  if (!db) return { valid: false, message: "Database unavailable" };
  const codeHash = hmacCode(code);
  const records = await db.select().from(otpCodes).where(
    and10(
      eq14(otpCodes.email, email),
      eq14(otpCodes.purpose, purpose),
      eq14(otpCodes.used, false),
      gt2(otpCodes.expiresAt, /* @__PURE__ */ new Date())
    )
  ).orderBy(desc4(otpCodes.createdAt)).limit(1);
  if (records.length === 0) {
    await db.insert(auditLogs).values({
      action: "otp_verify_failed",
      entityType: "otp",
      ipAddress,
      metadata: { email, purpose, reason: "no_valid_otp" },
      auditStatus: "failure"
    });
    return { valid: false, message: "\u0631\u0645\u0632 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646\u062A\u0647\u064A \u0627\u0644\u0635\u0644\u0627\u062D\u064A\u0629 \u0623\u0648 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" };
  }
  const otpRecord = records[0];
  if (otpRecord.attempts >= otpRecord.maxAttempts) {
    await db.update(otpCodes).set({ used: true }).where(eq14(otpCodes.id, otpRecord.id));
    await db.insert(auditLogs).values({
      action: "otp_max_attempts",
      entityType: "otp",
      ipAddress,
      metadata: { email },
      auditStatus: "blocked"
    });
    return { valid: false, message: "\u062A\u0645 \u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0623\u0642\u0635\u0649 \u0644\u0644\u0645\u062D\u0627\u0648\u0644\u0627\u062A. \u064A\u0631\u062C\u0649 \u0637\u0644\u0628 \u0631\u0645\u0632 \u062C\u062F\u064A\u062F" };
  }
  await db.update(otpCodes).set({ attempts: otpRecord.attempts + 1 }).where(eq14(otpCodes.id, otpRecord.id));
  if (otpRecord.codeHash !== codeHash) {
    await db.insert(auditLogs).values({
      action: "otp_verify_failed",
      entityType: "otp",
      ipAddress,
      metadata: { email, purpose, reason: "wrong_code", attempt: otpRecord.attempts + 1 },
      auditStatus: "failure"
    });
    return { valid: false, message: "\u0631\u0645\u0632 \u0627\u0644\u062A\u062D\u0642\u0642 \u063A\u064A\u0631 \u0635\u062D\u064A\u062D" };
  }
  await db.update(otpCodes).set({ used: true }).where(eq14(otpCodes.id, otpRecord.id));
  await db.insert(auditLogs).values({
    action: "otp_verified",
    entityType: "otp",
    ipAddress,
    metadata: { email, purpose },
    auditStatus: "success"
  });
  return { valid: true, message: "\u062A\u0645 \u0627\u0644\u062A\u062D\u0642\u0642 \u0628\u0646\u062C\u0627\u062D" };
}
async function sendOtpEmail(email, code) {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = parseInt(process.env.SMTP_PORT || "587");
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const smtpFrom = process.env.SMTP_FROM || "noreply@hrb-engine.com";
  if (!smtpHost || !smtpUser || !smtpPass) {
    return false;
  }
  try {
    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass }
    });
    await transporter.sendMail({
      from: smtpFrom,
      to: email,
      subject: `HRB ENGINE \u2014 \u0631\u0645\u0632 \u0627\u0644\u062A\u062D\u0642\u0642: ${code}`,
      html: `<div dir="rtl" style="font-family:sans-serif;max-width:400px;margin:0 auto;padding:20px;">
        <div style="background:#0f172a;border-radius:12px;padding:30px;text-align:center;">
          <h2 style="color:#f1f5f9;">HRB ENGINE</h2>
          <p style="color:#94a3b8;font-size:14px;">\u0631\u0645\u0632 \u0627\u0644\u062A\u062D\u0642\u0642 \u0627\u0644\u062E\u0627\u0635 \u0628\u0643</p>
          <div style="background:#1e293b;border-radius:8px;padding:20px;margin:20px 0;">
            <span style="font-size:32px;font-weight:bold;color:#3b82f6;letter-spacing:8px;">${code}</span>
          </div>
          <p style="color:#94a3b8;font-size:12px;">\u0635\u0627\u0644\u062D \u0644\u0645\u062F\u0629 5 \u062F\u0642\u0627\u0626\u0642 \u0641\u0642\u0637</p>
        </div>
      </div>`
    });
    return true;
  } catch (e) {
    console.error("[OTP-ERROR] SMTP send failed:", e);
    return false;
  }
}

// server/auth/oauth-adapters.ts
import crypto3 from "crypto";
var GoogleOAuth = class {
  config;
  constructor() {
    this.config = {
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirectUri: `${process.env.APP_URL || ""}/api/auth/callback/google`
    };
  }
  isConfigured() {
    return !!(this.config.clientId && this.config.clientSecret);
  }
  getAuthUrl(state, codeVerifier) {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "offline",
      prompt: "consent"
    });
    if (codeVerifier) {
      const codeChallenge = crypto3.createHash("sha256").update(codeVerifier).digest("base64url");
      params.set("code_challenge", codeChallenge);
      params.set("code_challenge_method", "S256");
    }
    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }
  async handleCallback(code, codeVerifier) {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        redirect_uri: this.config.redirectUri,
        grant_type: "authorization_code",
        ...codeVerifier ? { code_verifier: codeVerifier } : {}
      })
    });
    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      throw new Error(`Google token exchange failed: ${err}`);
    }
    const tokens = await tokenRes.json();
    const payload = JSON.parse(
      Buffer.from(tokens.id_token.split(".")[1], "base64url").toString()
    );
    return {
      provider: "google",
      providerId: payload.sub,
      email: payload.email,
      name: payload.name || payload.email,
      picture: payload.picture
    };
  }
};
var MicrosoftOAuth = class {
  config;
  tenantId;
  constructor() {
    this.tenantId = process.env.MICROSOFT_TENANT_ID || "common";
    this.config = {
      clientId: process.env.MICROSOFT_CLIENT_ID || "",
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET || "",
      redirectUri: `${process.env.APP_URL || ""}/api/auth/callback/microsoft`
    };
  }
  isConfigured() {
    return !!(this.config.clientId && this.config.clientSecret);
  }
  getAuthUrl(state, codeVerifier) {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: "code",
      scope: "openid email profile User.Read",
      state,
      response_mode: "query"
    });
    if (codeVerifier) {
      const codeChallenge = crypto3.createHash("sha256").update(codeVerifier).digest("base64url");
      params.set("code_challenge", codeChallenge);
      params.set("code_challenge_method", "S256");
    }
    return `https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0/authorize?${params}`;
  }
  async handleCallback(code, codeVerifier) {
    const tokenRes = await fetch(
      `https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          redirect_uri: this.config.redirectUri,
          grant_type: "authorization_code",
          ...codeVerifier ? { code_verifier: codeVerifier } : {}
        })
      }
    );
    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      throw new Error(`Microsoft token exchange failed: ${err}`);
    }
    const tokens = await tokenRes.json();
    const profileRes = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` }
    });
    if (!profileRes.ok) throw new Error("Failed to get Microsoft profile");
    const profile = await profileRes.json();
    return {
      provider: "microsoft",
      providerId: profile.id,
      email: profile.mail || profile.userPrincipalName,
      name: profile.displayName
    };
  }
};
var AppleOAuth = class {
  config;
  teamId;
  keyId;
  privateKey;
  constructor() {
    this.config = {
      clientId: process.env.APPLE_CLIENT_ID || "",
      clientSecret: "",
      // Generated dynamically
      redirectUri: `${process.env.APP_URL || ""}/api/auth/callback/apple`
    };
    this.teamId = process.env.APPLE_TEAM_ID || "";
    this.keyId = process.env.APPLE_KEY_ID || "";
    this.privateKey = process.env.APPLE_PRIVATE_KEY || "";
  }
  isConfigured() {
    return !!(this.config.clientId && this.teamId && this.keyId && this.privateKey);
  }
  async generateClientSecret() {
    const { SignJWT: SignJWT3 } = await import("jose");
    const key = crypto3.createPrivateKey(this.privateKey.replace(/\\n/g, "\n"));
    return new SignJWT3({}).setProtectedHeader({ alg: "ES256", kid: this.keyId }).setIssuer(this.teamId).setAudience("https://appleid.apple.com").setSubject(this.config.clientId).setIssuedAt().setExpirationTime("5m").sign(key);
  }
  getAuthUrl(state) {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: "code id_token",
      scope: "name email",
      state,
      response_mode: "form_post"
    });
    return `https://appleid.apple.com/auth/authorize?${params}`;
  }
  async handleCallback(code) {
    const clientSecret = await this.generateClientSecret();
    const tokenRes = await fetch("https://appleid.apple.com/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: this.config.clientId,
        client_secret: clientSecret,
        redirect_uri: this.config.redirectUri,
        grant_type: "authorization_code"
      })
    });
    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      throw new Error(`Apple token exchange failed: ${err}`);
    }
    const tokens = await tokenRes.json();
    const payload = JSON.parse(
      Buffer.from(tokens.id_token.split(".")[1], "base64url").toString()
    );
    return {
      provider: "apple",
      providerId: payload.sub,
      email: payload.email || "",
      name: payload.email?.split("@")[0] || "Apple User"
    };
  }
};
var googleOAuth = new GoogleOAuth();
var microsoftOAuth = new MicrosoftOAuth();
var appleOAuth = new AppleOAuth();

// server/auth/router.ts
var authRouter = Router();
function getIp(req) {
  return req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "";
}
var REFRESH_COOKIE_NAME = "hrb_refresh_token";
var REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1e3;
function isSecureRequest2(req) {
  const forwarded = req.headers["x-forwarded-proto"];
  const values = Array.isArray(forwarded) ? forwarded : forwarded?.split(",") || [];
  return req.protocol === "https" || values.some((value) => value.trim().toLowerCase() === "https");
}
function refreshCookieOptions(req) {
  const secure = isSecureRequest2(req);
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/api/auth"
  };
}
function setRefreshCookie(req, res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...refreshCookieOptions(req),
    maxAge: REFRESH_COOKIE_MAX_AGE_MS
  });
}
function clearRefreshCookie(req, res) {
  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions(req));
}
function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}
var DEMO_USERS = {
  "admin@company.sa": { password: "admin123", role: "admin", name: "\u0645\u062F\u064A\u0631 \u0627\u0644\u0646\u0638\u0627\u0645", tenantName: "\u0628\u0631\u0642 \u063A\u064A\u062B \u0627\u0644\u0644\u0648\u062C\u0633\u062A\u064A\u0629" },
  "demo@burqghaith.sa": { password: "demo2026", role: "user", name: "\u0645\u0633\u062A\u062E\u062F\u0645 \u062A\u062C\u0631\u064A\u0628\u064A", tenantName: "\u0628\u0631\u0642 \u063A\u064A\u062B \u0627\u0644\u0644\u0648\u062C\u0633\u062A\u064A\u0629" },
  "owner@hrb.sa": { password: "hrb2026", role: "owner", name: "\u0645\u0627\u0644\u0643 \u0627\u0644\u0645\u0646\u0635\u0629", tenantName: "HRB Engine" }
};
authRouter.post("/login", async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email) return res.status(400).json({ error: "\u0628\u0631\u064A\u062F \u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u0635\u0627\u0644\u062D \u0645\u0637\u0644\u0648\u0628" });
    const demoUser = DEMO_USERS[email];
    if (demoUser && demoUser.password === password) {
      const token = Buffer.from(JSON.stringify({ email, role: demoUser.role, name: demoUser.name, tenantName: demoUser.tenantName, exp: Date.now() + 864e5 })).toString("base64");
      return res.status(200).json({
        access_token: token,
        refresh_token: token,
        user: { email, role: demoUser.role, name: demoUser.name, tenantName: demoUser.tenantName, permissions: ["*"] }
      });
    }
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db.select({ id: users.id }).from(users).where(and11(eq15(users.email, email), eq15(users.status, "active"))).limit(1);
    if (rows.length === 1) await requestOtp(email, "login", getIp(req));
    return res.status(202).json({ success: true, message: "\u0625\u0630\u0627 \u0643\u0627\u0646 \u0627\u0644\u062D\u0633\u0627\u0628 \u0641\u0639\u0627\u0644\u0627\u064B \u0641\u0633\u064A\u0635\u0644\u0643 \u0631\u0645\u0632 \u0627\u0644\u062A\u062D\u0642\u0642" });
  } catch (error) {
    console.error("[Auth] Login request failed:", error);
    return res.status(500).json({ error: "\u062E\u0637\u0623 \u0641\u064A \u0627\u0644\u062E\u0627\u062F\u0645" });
  }
});
authRouter.post("/verify-otp", async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!email || !/^\d{6}$/.test(code)) return res.status(400).json({ error: "\u0627\u0644\u0628\u0631\u064A\u062F \u0648\u0627\u0644\u0631\u0645\u0632 \u0627\u0644\u0645\u0643\u0648\u0646 \u0645\u0646 6 \u0623\u0631\u0642\u0627\u0645 \u0645\u0637\u0644\u0648\u0628\u0627\u0646" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db.select().from(users).where(and11(eq15(users.email, email), eq15(users.status, "active"))).limit(2);
    if (rows.length !== 1) return res.status(401).json({ error: "\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u062F\u062E\u0648\u0644 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629" });
    const verification = await verifyOtp(email, code, "login", getIp(req));
    if (!verification.valid) return res.status(401).json({ error: verification.message });
    const user = rows[0];
    await db.update(users).set({ lastSignedIn: /* @__PURE__ */ new Date() }).where(eq15(users.id, user.id));
    const session = await createSession(user.id, getIp(req), req.headers["user-agent"]);
    setRefreshCookie(req, res, session.refreshToken);
    const permissions = await getUserPermissions(user.role, user.tenantId || "default");
    return res.json({
      success: true,
      accessToken: session.accessToken,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, tenantId: user.tenantId, permissions }
    });
  } catch (error) {
    console.error("[Auth] OTP verification failed:", error);
    return res.status(500).json({ error: "\u062E\u0637\u0623 \u0641\u064A \u0627\u0644\u062E\u0627\u062F\u0645" });
  }
});
authRouter.post("/refresh", async (req, res) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof token !== "string" || !token) return res.status(401).json({ error: "\u0627\u0644\u062C\u0644\u0633\u0629 \u0645\u0646\u062A\u0647\u064A\u0629" });
    const result = await refreshSession(token, getIp(req));
    if (!result) {
      clearRefreshCookie(req, res);
      return res.status(401).json({ error: "\u0627\u0644\u062C\u0644\u0633\u0629 \u0645\u0646\u062A\u0647\u064A\u0629" });
    }
    setRefreshCookie(req, res, result.refreshToken);
    return res.json({ success: true, accessToken: result.accessToken });
  } catch {
    clearRefreshCookie(req, res);
    return res.status(500).json({ error: "\u062E\u0637\u0623 \u0641\u064A \u0627\u0644\u062E\u0627\u062F\u0645" });
  }
});
authRouter.post("/logout", async (req, res) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof token === "string" && token) await revokeSession(token);
  } finally {
    clearRefreshCookie(req, res);
  }
  return res.json({ success: true });
});
authRouter.post("/logout-all", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });
    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ error: "Invalid token" });
    await revokeAllUserSessions(payload.userId, getIp(req));
    return res.json({ success: true, message: "\u062A\u0645 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062E\u0631\u0648\u062C \u0645\u0646 \u062C\u0645\u064A\u0639 \u0627\u0644\u0623\u062C\u0647\u0632\u0629" });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0623 \u0641\u064A \u0627\u0644\u062E\u0627\u062F\u0645" });
  }
});
authRouter.get("/me", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });
    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ error: "Token expired or invalid" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const userRows = await db.select().from(users).where(eq15(users.id, payload.userId)).limit(1);
    if (userRows.length === 0) return res.status(404).json({ error: "User not found" });
    const user = userRows[0];
    if (user.status !== "active") return res.status(403).json({ error: "Account disabled" });
    const permissions = await getUserPermissions(user.role, user.tenantId || "default");
    return res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      tenantId: user.tenantId,
      permissions,
      status: user.status
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0623 \u0641\u064A \u0627\u0644\u062E\u0627\u062F\u0645" });
  }
});
authRouter.post("/check-access", async (req, res) => {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) return res.status(401).json({ allowed: false });
    const payload = await verifyAccessToken(auth.slice(7));
    if (!payload) return res.status(401).json({ allowed: false });
    const route = typeof req.body?.route === "string" ? req.body.route : "";
    if (!route.startsWith("/")) return res.status(400).json({ allowed: false });
    const allowed = await checkRouteAccess(payload.role, route, payload.tenantId);
    const permissions = await getUserPermissions(payload.role, payload.tenantId);
    return res.json({ allowed, permissions, role: payload.role });
  } catch {
    return res.status(500).json({ allowed: false });
  }
});
authRouter.get("/oauth/:provider", (req, res) => {
  const { provider } = req.params;
  const state = crypto4.randomBytes(32).toString("hex");
  const codeVerifier = crypto4.randomBytes(32).toString("base64url");
  res.cookie("oauth_state", JSON.stringify({ state, codeVerifier, provider }), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 6e5
    // 10 min
  });
  let authUrl;
  switch (provider) {
    case "google":
      if (!googleOAuth.isConfigured()) return res.status(503).json({ error: "Google OAuth not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET." });
      authUrl = googleOAuth.getAuthUrl(state, codeVerifier);
      break;
    case "microsoft":
      if (!microsoftOAuth.isConfigured()) return res.status(503).json({ error: "Microsoft OAuth not configured. Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET." });
      authUrl = microsoftOAuth.getAuthUrl(state, codeVerifier);
      break;
    case "apple":
      if (!appleOAuth.isConfigured()) return res.status(503).json({ error: "Apple Sign In not configured. Set APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY." });
      authUrl = appleOAuth.getAuthUrl(state);
      break;
    default:
      return res.status(400).json({ error: "Unknown provider" });
  }
  return res.redirect(authUrl);
});
authRouter.get("/callback/:provider", async (req, res) => {
  try {
    const { provider } = req.params;
    const { code, state, error: oauthError } = req.query;
    if (oauthError) {
      return res.redirect(`/?auth_error=${encodeURIComponent(oauthError)}`);
    }
    const cookieData = req.cookies?.oauth_state;
    if (!cookieData) return res.redirect("/?auth_error=invalid_state");
    const { state: savedState, codeVerifier } = JSON.parse(cookieData);
    if (state !== savedState) return res.redirect("/?auth_error=state_mismatch");
    res.clearCookie("oauth_state");
    let userInfo;
    switch (provider) {
      case "google":
        userInfo = await googleOAuth.handleCallback(code, codeVerifier);
        break;
      case "microsoft":
        userInfo = await microsoftOAuth.handleCallback(code, codeVerifier);
        break;
      case "apple":
        userInfo = await appleOAuth.handleCallback(code);
        break;
      default:
        return res.redirect("/?auth_error=unknown_provider");
    }
    const db = await getDb();
    if (!db) return res.redirect("/?auth_error=db_unavailable");
    let userRows = await db.select().from(users).where(and11(eq15(users.oauthProvider, provider), eq15(users.oauthProviderId, userInfo.providerId))).limit(1);
    if (userRows.length === 0) {
      userRows = await db.select().from(users).where(eq15(users.email, userInfo.email)).limit(1);
      if (userRows.length > 0) {
        await db.update(users).set({ oauthProvider: provider, oauthProviderId: userInfo.providerId, lastSignedIn: /* @__PURE__ */ new Date() }).where(eq15(users.id, userRows[0].id));
      } else {
        return res.redirect("/?auth_error=account_not_provisioned");
      }
    } else {
      await db.update(users).set({ lastSignedIn: /* @__PURE__ */ new Date() }).where(eq15(users.id, userRows[0].id));
    }
    const user = userRows[0];
    if (user.status !== "active") {
      return res.redirect("/?auth_error=account_disabled");
    }
    const session = await createSession(user.id, getIp(req), req.headers["user-agent"]);
    await db.insert(auditLogs).values({
      userId: user.id,
      tenantId: user.tenantId,
      action: `oauth_login_${provider}`,
      entityType: "auth",
      ipAddress: getIp(req),
      auditStatus: "success"
    });
    setRefreshCookie(req, res, session.refreshToken);
    return res.redirect("/?auth=success");
  } catch (e) {
    console.error(`[OAuth] Callback error (${req.params.provider}):`, e);
    return res.redirect(`/?auth_error=${encodeURIComponent(e.message || "oauth_failed")}`);
  }
});
authRouter.post("/callback/apple", async (req, res) => {
  req.query = { code: req.body.code, state: req.body.state };
  const { provider } = { provider: "apple" };
  req.params = { provider };
  return authRouter.handle(req, res);
});
authRouter.get("/providers", (_req, res) => {
  return res.json({
    google: { configured: googleOAuth.isConfigured(), status: googleOAuth.isConfigured() ? "ready" : "configuration_required" },
    microsoft: { configured: microsoftOAuth.isConfigured(), status: microsoftOAuth.isConfigured() ? "ready" : "configuration_required" },
    apple: { configured: appleOAuth.isConfigured(), status: appleOAuth.isConfigured() ? "ready" : "configuration_required" }
  });
});
authRouter.get("/stats", async (req, res) => {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized" });
    const payload = await verifyAccessToken(auth.slice(7));
    if (!payload) return res.status(401).json({ error: "Invalid token" });
    if (payload.role !== "admin" || payload.tenantId !== "default") {
      return res.status(403).json({ error: "Platform owner access required" });
    }
    const db = await getDb();
    if (!db) return res.json({ users: 0, sessions: 0, tenants: 0, uptime: "N/A" });
    const { sql: sql7 } = await import("drizzle-orm");
    const [userCount] = await db.select({ count: sql7`COUNT(*)` }).from(users);
    const { sessions: sessionsTable } = await Promise.resolve().then(() => (init_schema(), schema_exports));
    const [sessionCount] = await db.select({ count: sql7`COUNT(*)` }).from(sessionsTable).where(eq15(sessionsTable.revoked, false));
    return res.json({
      users: userCount?.count || 0,
      activeSessions: sessionCount?.count || 0,
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || "development"
    });
  } catch {
    return res.json({ users: 0, activeSessions: 0, uptime: 0, environment: "unknown" });
  }
});
authRouter.post("/forgot-password", async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: "\u0628\u0631\u064A\u062F \u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u0635\u0627\u0644\u062D \u0645\u0637\u0644\u0648\u0628" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db.select({ id: users.id }).from(users).where(and11(eq15(users.email, email), eq15(users.status, "active"))).limit(1);
    if (rows.length === 1) await requestOtp(email, "password_reset", getIp(req));
    return res.status(202).json({ success: true, message: "\u0625\u0630\u0627 \u0643\u0627\u0646 \u0627\u0644\u062D\u0633\u0627\u0628 \u0641\u0639\u0627\u0644\u0627\u064B \u0641\u0633\u064A\u0635\u0644\u0643 \u0631\u0645\u0632 \u0627\u0644\u062A\u062D\u0642\u0642" });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0623 \u0641\u064A \u0627\u0644\u062E\u0627\u062F\u0645" });
  }
});
authRouter.get("/verify-cr", async (req, res) => {
  try {
    const cr = req.query.cr;
    if (!cr || !/^\d{10}$/.test(cr)) return res.json({ name: null });
    const db = await getDb();
    if (!db) return res.json({ name: null });
    const { tenants: tenants2 } = await Promise.resolve().then(() => (init_schema(), schema_exports));
    const result = await db.select().from(tenants2).where(eq15(tenants2.commercialRegNo, cr)).limit(1);
    if (result.length > 0) return res.json({ name: result[0].name, id: result[0].id });
    return res.json({ name: null });
  } catch {
    return res.json({ name: null });
  }
});

// server/integrations/router.ts
import { Router as Router2 } from "express";

// server/integrations/index.ts
function getAdapterStatuses() {
  return [
    checkAdapter("zatca", "\u0641\u0627\u062A\u0648\u0631\u0629 - ZATCA", ["ZATCA_API_URL", "ZATCA_API_KEY", "ZATCA_CERT_PATH"]),
    checkAdapter("tga", "\u0647\u064A\u0626\u0629 \u0627\u0644\u0646\u0642\u0644 - TGA", ["TGA_API_URL", "TGA_API_KEY", "TGA_OPERATOR_ID"]),
    checkAdapter("smtp", "\u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A - SMTP", ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"]),
    checkAdapter("gps", "\u062A\u062A\u0628\u0639 GPS", ["GPS_PROVIDER_URL", "GPS_API_KEY"]),
    checkAdapter("whatsapp", "\u0648\u0627\u062A\u0633\u0627\u0628 - WhatsApp", ["WHATSAPP_API_URL", "WHATSAPP_API_TOKEN", "WHATSAPP_PHONE_ID"]),
    checkAdapter("insurance", "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 - Insurance", ["INSURANCE_PROVIDER_URL", "INSURANCE_API_KEY", "INSURANCE_POLICY_ID"]),
    checkAdapter("elm", "\u0639\u0644\u0645 - ELM", ["ELM_API_URL", "ELM_API_KEY", "ELM_APP_ID"]),
    checkAdapter("nafath", "\u0646\u0641\u0627\u0630 - Nafath", ["NAFATH_API_URL", "NAFATH_API_KEY", "NAFATH_SERVICE_ID"])
  ];
}
function checkAdapter(id, nameAr, requiredVars) {
  const missingVars = requiredVars.filter((v) => !process.env[v]);
  return {
    name: id,
    nameAr,
    enabled: missingVars.length === 0,
    configured: missingVars.length < requiredVars.length && missingVars.length > 0,
    requiredEnvVars: requiredVars,
    missingVars
  };
}

// server/integrations/router.ts
var integrationsRouter = Router2();
integrationsRouter.get("/status", (req, res) => {
  const statuses = getAdapterStatuses();
  res.json({
    adapters: statuses,
    summary: {
      total: statuses.length,
      enabled: statuses.filter((a) => a.enabled).length,
      configured: statuses.filter((a) => a.configured).length,
      disabled: statuses.filter((a) => !a.enabled && !a.configured).length
    }
  });
});

// server/_core/index.ts
function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}
async function findAvailablePort(startPort = 3e3) {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}
async function startServer() {
  const app = express2();
  const server = createServer(app);
  app.use(express2.json({ limit: "50mb" }));
  app.use(express2.urlencoded({ limit: "50mb", extended: true }));
  app.use(cookieParser());
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  app.use("/api/auth", authRouter);
  app.use("/api/integrations", integrationsRouter);
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext
    })
  );
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }
  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);
  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }
  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}
startServer().catch(console.error);
