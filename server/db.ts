import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { sql } from "drizzle-orm";
import { InsertUser, users } from "../drizzle/schema";
import { ENV } from './_core/env';

let _pool: Pool | null = null;
let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _pool = new Pool({ connectionString: process.env.DATABASE_URL });
      _db = drizzle(_pool);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// Helper: run raw SQL and return rows array
async function rawQuery<T = Record<string, unknown>>(query: ReturnType<typeof sql>): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute(query) as unknown as { rows?: T[] } | T[];
  return Array.isArray(result) ? result : (result.rows ?? []);
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) { console.warn("[Database] Cannot upsert user: database not available"); return; }
  try {
    const values: InsertUser = { openId: user.openId };
    const updateSet: Record<string, unknown> = {};
    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];
    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };
    textFields.forEach(assignNullable);
    if (user.lastSignedIn !== undefined) { values.lastSignedIn = user.lastSignedIn; updateSet.lastSignedIn = user.lastSignedIn; }
    if (user.role !== undefined) { values.role = user.role; updateSet.role = user.role; }
    else if (user.openId === ENV.ownerOpenId) { values.role = 'admin'; updateSet.role = 'admin'; }
    if (!values.lastSignedIn) values.lastSignedIn = new Date();
    if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
    await db.insert(users).values(values).onConflictDoUpdate({ target: users.openId, set: updateSet });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) { console.warn("[Database] Cannot get user: database not available"); return undefined; }
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ===== DASHBOARD =====
export async function getDashboardStats() {
  const db = await getDb();
  if (!db) return null;
  const [shipmentStats] = await rawQuery<{total:number,inTransit:number,pending:number,delivered:number,cancelled:number,totalValue:number}>(sql`
    SELECT COUNT(*) as total,
      SUM(CASE WHEN status='in_transit' THEN 1 ELSE 0 END) as inTransit,
      SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) as delivered,
      SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) as cancelled,
      SUM(value) as totalValue FROM shipments`);
  const [vehicleStats] = await rawQuery<{total:number,active:number,maintenance:number,inactive:number}>(sql`
    SELECT COUNT(*) as total,
      SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active,
      SUM(CASE WHEN status='maintenance' THEN 1 ELSE 0 END) as maintenance,
      SUM(CASE WHEN status='inactive' THEN 1 ELSE 0 END) as inactive FROM vehicles`);
  const [customerStats] = await rawQuery<{total:number}>(sql`SELECT COUNT(*) as total FROM customers`);
  const [employeeStats] = await rawQuery<{total:number,active:number}>(sql`SELECT COUNT(*) as total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active FROM employees`);
  const [invoiceStats] = await rawQuery<{paidRevenue:number,overdueAmount:number,overdueCount:number}>(sql`
    SELECT SUM(CASE WHEN status='paid' THEN amount ELSE 0 END) as paidRevenue,
      SUM(CASE WHEN status='overdue' THEN amount ELSE 0 END) as overdueAmount,
      COUNT(CASE WHEN status='overdue' THEN 1 END) as overdueCount FROM invoices`);
  const monthlyRevenue = await rawQuery<{month:string,revenue:number,count:number}>(sql`
    SELECT DATE_FORMAT(createdAt, '%Y-%m') as month, SUM(amount) as revenue, COUNT(*) as count
    FROM invoices WHERE status='paid' AND createdAt >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
    GROUP BY DATE_FORMAT(createdAt, '%Y-%m') ORDER BY month ASC`);
  const recentShipments = await rawQuery(sql`
    SELECT s.*, c.name as customerName FROM shipments s
    LEFT JOIN customers c ON s.customerId = c.id
    ORDER BY s.createdAt DESC LIMIT 5`);
  return { shipmentStats, vehicleStats, customerStats, employeeStats, invoiceStats, monthlyRevenue, recentShipments };
}

// ===== SHIPMENTS =====
export async function getShipments(page = 1, limit = 20, search = '', status = '') {
  const offset = (page - 1) * limit;
  const searchCond = search ? sql`AND (s.trackingNumber LIKE ${`%${search}%`} OR c.name LIKE ${`%${search}%`} OR s.origin LIKE ${`%${search}%`} OR s.destination LIKE ${`%${search}%`})` : sql``;
  const statusCond = status ? sql`AND s.status = ${status}` : sql``;
  const data = await rawQuery(sql`
    SELECT s.*, c.name as customerName, e.name as driverName, v.plateNumber
    FROM shipments s
    LEFT JOIN customers c ON s.customerId = c.id
    LEFT JOIN employees e ON s.driverId = e.id
    LEFT JOIN vehicles v ON s.vehicleId = v.id
    WHERE 1=1 ${searchCond} ${statusCond}
    ORDER BY s.createdAt DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{total:number}>(sql`
    SELECT COUNT(*) as total FROM shipments s
    LEFT JOIN customers c ON s.customerId = c.id
    WHERE 1=1 ${searchCond} ${statusCond}`);
  return { data, total: countRow?.total || 0 };
}

export async function getShipmentById(id: number) {
  const rows = await rawQuery(sql`
    SELECT s.*, c.name as customerName, c.phone as customerPhone,
           e.name as driverName, e.phone as driverPhone,
           v.plateNumber, v.type as vehicleType
    FROM shipments s
    LEFT JOIN customers c ON s.customerId = c.id
    LEFT JOIN employees e ON s.driverId = e.id
    LEFT JOIN vehicles v ON s.vehicleId = v.id
    WHERE s.id = ${id}`);
  return rows[0] || null;
}

// ===== VEHICLES =====
export async function getVehicles(page = 1, limit = 20, search = '', status = '') {
  const offset = (page - 1) * limit;
  const searchCond = search ? sql`AND (v.plateNumber LIKE ${`%${search}%`} OR v.brand LIKE ${`%${search}%`} OR v.model LIKE ${`%${search}%`})` : sql``;
  const statusCond = status ? sql`AND v.status = ${status}` : sql``;
  const data = await rawQuery(sql`
    SELECT v.*, e.name as driverName, e.phone as driverPhone
    FROM vehicles v LEFT JOIN employees e ON v.assignedDriverId = e.id
    WHERE 1=1 ${searchCond} ${statusCond}
    ORDER BY v.createdAt DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{total:number}>(sql`SELECT COUNT(*) as total FROM vehicles v WHERE 1=1 ${searchCond} ${statusCond}`);
  return { data, total: countRow?.total || 0 };
}

// ===== CUSTOMERS =====
export async function getCustomers(page = 1, limit = 20, search = '') {
  const offset = (page - 1) * limit;
  const searchCond = search ? sql`AND (name LIKE ${`%${search}%`} OR phone LIKE ${`%${search}%`} OR city LIKE ${`%${search}%`})` : sql``;
  const data = await rawQuery(sql`SELECT * FROM customers WHERE 1=1 ${searchCond} ORDER BY totalOrders DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{total:number}>(sql`SELECT COUNT(*) as total FROM customers WHERE 1=1 ${searchCond}`);
  return { data, total: countRow?.total || 0 };
}

export async function getCustomerById(id: number) {
  const rows = await rawQuery(sql`SELECT * FROM customers WHERE id = ${id}`);
  const customer = rows[0];
  if (!customer) return null;
  const shipments = await rawQuery(sql`
    SELECT s.*, v.plateNumber FROM shipments s LEFT JOIN vehicles v ON s.vehicleId = v.id
    WHERE s.customerId = ${id} ORDER BY s.createdAt DESC LIMIT 10`);
  const invoices = await rawQuery(sql`SELECT * FROM invoices WHERE customerId = ${id} ORDER BY createdAt DESC LIMIT 10`);
  return { ...customer, shipments, invoices };
}

// ===== EMPLOYEES =====
export async function getEmployees(page = 1, limit = 20, search = '', role = '') {
  const offset = (page - 1) * limit;
  const searchCond = search ? sql`AND (name LIKE ${`%${search}%`} OR phone LIKE ${`%${search}%`})` : sql``;
  const roleCond = role ? sql`AND role = ${role}` : sql``;
  const data = await rawQuery(sql`SELECT * FROM employees WHERE 1=1 ${searchCond} ${roleCond} ORDER BY name ASC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{total:number}>(sql`SELECT COUNT(*) as total FROM employees WHERE 1=1 ${searchCond} ${roleCond}`);
  return { data, total: countRow?.total || 0 };
}

// ===== SPARE PARTS =====
export async function getSpareParts(page = 1, limit = 20, search = '') {
  const offset = (page - 1) * limit;
  const searchCond = search ? sql`AND (name LIKE ${`%${search}%`} OR partNumber LIKE ${`%${search}%`} OR category LIKE ${`%${search}%`})` : sql``;
  const data = await rawQuery(sql`SELECT * FROM spareParts WHERE 1=1 ${searchCond} ORDER BY category, name LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{total:number}>(sql`SELECT COUNT(*) as total FROM spareParts WHERE 1=1 ${searchCond}`);
  return { data, total: countRow?.total || 0 };
}

// ===== INVOICES =====
export async function getInvoices(page = 1, limit = 20, search = '', status = '') {
  const offset = (page - 1) * limit;
  const searchCond = search ? sql`AND (i.invoiceNumber LIKE ${`%${search}%`} OR c.name LIKE ${`%${search}%`})` : sql``;
  const statusCond = status ? sql`AND i.status = ${status}` : sql``;
  const data = await rawQuery(sql`
    SELECT i.*, c.name as customerName FROM invoices i LEFT JOIN customers c ON i.customerId = c.id
    WHERE 1=1 ${searchCond} ${statusCond} ORDER BY i.createdAt DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{total:number}>(sql`SELECT COUNT(*) as total FROM invoices i LEFT JOIN customers c ON i.customerId = c.id WHERE 1=1 ${searchCond} ${statusCond}`);
  return { data, total: countRow?.total || 0 };
}

// ===== TRIPS =====
export async function getTrips(page = 1, limit = 20) {
  const offset = (page - 1) * limit;
  const data = await rawQuery(sql`
    SELECT t.*, v.plateNumber, v.brand, e.name as driverName FROM trips t
    LEFT JOIN vehicles v ON t.vehicleId = v.id
    LEFT JOIN employees e ON t.driverId = e.id
    ORDER BY t.createdAt DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{total:number}>(sql`SELECT COUNT(*) as total FROM trips`);
  return { data, total: countRow?.total || 0 };
}
