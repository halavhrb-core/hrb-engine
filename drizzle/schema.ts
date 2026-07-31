import { decimal, int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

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
