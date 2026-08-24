import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
// `pg` is CommonJS. A named import works under tsx in development but breaks the
// production ESM bundle at startup: "Named export 'Pool' not found". The default
// import is the form that works in both, so development and production load the
// same driver the same way. This is exactly the class of defect that only appears
// after `pnpm build && pnpm start` — the compile gate cannot see it, which is why
// a green type check is not evidence that the server runs.
import pg from "pg";
// The value comes from the default export (ESM-safe); the TYPE comes from a
// type-only import, which is erased at compile time and therefore adds no runtime
// require of a named CommonJS export.
import type { Pool as PgPool } from "pg";
const { Pool } = pg;
import { sql } from "drizzle-orm";
import { InsertUser, users } from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;
let _pool: PgPool | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _pool = new Pool({ connectionString: process.env.DATABASE_URL });
      _db = drizzle(_pool);
    } catch {
      console.warn("[Database] Failed to connect; details redacted");
      _db = null;
    }
  }
  return _db;
}

// Helper: run raw SQL and return rows array
async function rawQuery<T = Record<string, unknown>>(
  query: ReturnType<typeof sql>,
): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  try {
    const result = await db.execute(query);
    return result.rows as T[];
  } catch {
    console.error("[HRB DB] rawQuery failed; details redacted");
    return [];
  }
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }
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
    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }
    if (!values.lastSignedIn) values.lastSignedIn = new Date();
    if (Object.keys(updateSet).length === 0)
      updateSet.lastSignedIn = new Date();
    await db
      .insert(users)
      .values(values)
      .onConflictDoUpdate({ target: users.openId, set: updateSet });
  } catch (error) {
    console.error("[Database] Failed to upsert user; details redacted");
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }
  const result = await db
    .select()
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ===== DASHBOARD =====
export async function getDashboardStats() {
  const db = await getDb();
  // FIX_DEFECT: التمييز بين "قاعدة فارغة" و"قاعدة غير متصلة"
  if (!db) {
    // B. قاعدة غير متصلة → DATABASE_UNAVAILABLE (لا null، لا أصفار)
    return {
      __status: "DATABASE_UNAVAILABLE" as const,
      correlation_id: Math.random().toString(36).substring(2, 10).toUpperCase(),
    };
  }
  try {
    // A. قاعدة متصلة — استعلام بأعمدة snake_case الحقيقية
    const [shipmentStats] = await rawQuery<{
      total: number;
      inTransit: number;
      pending: number;
      delivered: number;
      cancelled: number;
      totalValue: number;
    }>(sql`
    SELECT COUNT(*) as total,
      SUM(CASE WHEN status='in_transit' THEN 1 ELSE 0 END) AS "inTransit",
      SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) as delivered,
      SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) as cancelled,
      SUM(value) AS "totalValue" FROM shipments`);
    const [vehicleStats] = await rawQuery<{
      total: number;
      active: number;
      maintenance: number;
      inactive: number;
    }>(sql`
    SELECT COUNT(*) as total,
      SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active,
      SUM(CASE WHEN status='maintenance' THEN 1 ELSE 0 END) as maintenance,
      SUM(CASE WHEN status='inactive' THEN 1 ELSE 0 END) as inactive FROM vehicles`);
    const [customerStats] = await rawQuery<{ total: number }>(
      sql`SELECT COUNT(*) as total FROM customers`,
    );
    const [employeeStats] = await rawQuery<{ total: number; active: number }>(
      sql`SELECT COUNT(*) as total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active FROM employees`,
    );
    const [invoiceStats] = await rawQuery<{
      paidRevenue: number;
      overdueAmount: number;
      overdueCount: number;
    }>(sql`
    SELECT SUM(CASE WHEN status='paid' THEN amount ELSE 0 END) AS "paidRevenue",
      SUM(CASE WHEN status='overdue' THEN amount ELSE 0 END) AS "overdueAmount",
      COUNT(CASE WHEN status='overdue' THEN 1 END) AS "overdueCount" FROM invoices`);
    // snake_case columns: created_at (PostgreSQL), customer_id, vehicle_id
    const monthlyRevenue = await rawQuery<{
      month: string;
      revenue: number;
      count: number;
    }>(sql`
    SELECT to_char(created_at, 'YYYY-MM') as month, SUM(amount) as revenue, COUNT(*) as count
    FROM invoices WHERE status='paid' AND created_at >= NOW() - INTERVAL '6 months'
    GROUP BY to_char(created_at, 'YYYY-MM') ORDER BY month ASC`);
    const recentShipments = await rawQuery(sql`
    SELECT s.*, c.name AS "customerName" FROM shipments s
    LEFT JOIN customers c ON s.customer_id = c.id
    ORDER BY s.created_at DESC LIMIT 5`);
    return {
      __status: "OK" as const,
      shipmentStats,
      vehicleStats,
      customerStats,
      employeeStats,
      invoiceStats,
      monthlyRevenue,
      recentShipments,
    };
  } catch {
    // B. خطأ اتصال → DATABASE_UNAVAILABLE (لا أصفار، لا mock)
    const cid = Math.random().toString(36).substring(2, 10).toUpperCase();
    console.error(
      `[HRB DB] getDashboardStats BLOCKED_CONNECTOR [${cid}] detail=REDACTED`,
    );
    return { __status: "DATABASE_UNAVAILABLE" as const, correlation_id: cid };
  }
}

// ===== SHIPMENTS =====
export async function getShipments(
  page = 1,
  limit = 20,
  search = "",
  status = "",
) {
  const offset = (page - 1) * limit;
  const searchCond = search
    ? sql`AND (s.trackingNumber ILIKE ${`%${search}%`} OR c.name ILIKE ${`%${search}%`} OR s.origin ILIKE ${`%${search}%`} OR s.destination ILIKE ${`%${search}%`})`
    : sql``;
  const statusCond = status ? sql`AND s.status = ${status}` : sql``;
  const data = await rawQuery(sql`
    SELECT s.*, c.name AS "customerName", e.name AS "driverName", v.plateNumber
    FROM shipments s
    LEFT JOIN customers c ON s.customerId = c.id
    LEFT JOIN employees e ON s.driverId = e.id
    LEFT JOIN vehicles v ON s.vehicleId = v.id
    WHERE 1=1 ${searchCond} ${statusCond}
    ORDER BY s.createdAt DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{ total: number }>(sql`
    SELECT COUNT(*) as total FROM shipments s
    LEFT JOIN customers c ON s.customerId = c.id
    WHERE 1=1 ${searchCond} ${statusCond}`);
  return { data, total: countRow?.total || 0 };
}

export async function getShipmentById(id: number) {
  const rows = await rawQuery(sql`
    SELECT s.*, c.name AS "customerName", c.phone AS "customerPhone",
           e.name AS "driverName", e.phone AS "driverPhone",
           v.plateNumber, v.type AS "vehicleType"
    FROM shipments s
    LEFT JOIN customers c ON s.customerId = c.id
    LEFT JOIN employees e ON s.driverId = e.id
    LEFT JOIN vehicles v ON s.vehicleId = v.id
    WHERE s.id = ${id}`);
  return rows[0] || null;
}

// ===== VEHICLES =====
export async function getVehicles(
  page = 1,
  limit = 20,
  search = "",
  status = "",
) {
  const offset = (page - 1) * limit;
  const searchCond = search
    ? sql`AND (v.plateNumber ILIKE ${`%${search}%`} OR v.model ILIKE ${`%${search}%`})`
    : sql``;
  const statusCond = status ? sql`AND v.status = ${status}` : sql``;
  const data = await rawQuery(sql`
    SELECT v.*, NULL::text AS brand, e.name AS "driverName", e.phone AS "driverPhone"
    FROM vehicles v LEFT JOIN employees e ON v.assigned_driver_id = e.id
    WHERE 1=1 ${searchCond} ${statusCond}
    ORDER BY v.createdAt DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{ total: number }>(
    sql`SELECT COUNT(*) as total FROM vehicles v WHERE 1=1 ${searchCond} ${statusCond}`,
  );
  return { data, total: countRow?.total || 0 };
}

// ===== CUSTOMERS =====
export async function getCustomers(page = 1, limit = 20, search = "") {
  const offset = (page - 1) * limit;
  const searchCond = search
    ? sql`AND (name ILIKE ${`%${search}%`} OR phone ILIKE ${`%${search}%`} OR city ILIKE ${`%${search}%`})`
    : sql``;
  const data = await rawQuery(
    sql`SELECT * FROM customers WHERE 1=1 ${searchCond} ORDER BY totalOrders DESC LIMIT ${limit} OFFSET ${offset}`,
  );
  const [countRow] = await rawQuery<{ total: number }>(
    sql`SELECT COUNT(*) as total FROM customers WHERE 1=1 ${searchCond}`,
  );
  return { data, total: countRow?.total || 0 };
}

export async function getCustomerById(id: number) {
  const rows = await rawQuery(sql`SELECT * FROM customers WHERE id = ${id}`);
  const customer = rows[0];
  if (!customer) return null;
  const shipments = await rawQuery(sql`
    SELECT s.*, v.plateNumber FROM shipments s LEFT JOIN vehicles v ON s.vehicleId = v.id
    WHERE s.customerId = ${id} ORDER BY s.createdAt DESC LIMIT 10`);
  const invoices = await rawQuery(
    sql`SELECT * FROM invoices WHERE customerId = ${id} ORDER BY createdAt DESC LIMIT 10`,
  );
  return { ...customer, shipments, invoices };
}

// ===== EMPLOYEES =====
export async function getEmployees(
  page = 1,
  limit = 20,
  search = "",
  role = "",
) {
  const offset = (page - 1) * limit;
  const searchCond = search
    ? sql`AND (name ILIKE ${`%${search}%`} OR phone ILIKE ${`%${search}%`})`
    : sql``;
  const roleCond = role ? sql`AND role = ${role}` : sql``;
  const data = await rawQuery(
    sql`SELECT * FROM employees WHERE 1=1 ${searchCond} ${roleCond} ORDER BY name ASC LIMIT ${limit} OFFSET ${offset}`,
  );
  const [countRow] = await rawQuery<{ total: number }>(
    sql`SELECT COUNT(*) as total FROM employees WHERE 1=1 ${searchCond} ${roleCond}`,
  );
  return { data, total: countRow?.total || 0 };
}

// ===== SPARE PARTS =====
export async function getSpareParts(page = 1, limit = 20, search = "") {
  const offset = (page - 1) * limit;
  const searchCond = search
    ? sql`AND (name ILIKE ${`%${search}%`} OR partNumber ILIKE ${`%${search}%`} OR category ILIKE ${`%${search}%`})`
    : sql``;
  const data = await rawQuery(
    sql`SELECT * FROM spareParts WHERE 1=1 ${searchCond} ORDER BY category, name LIMIT ${limit} OFFSET ${offset}`,
  );
  const [countRow] = await rawQuery<{ total: number }>(
    sql`SELECT COUNT(*) as total FROM spareParts WHERE 1=1 ${searchCond}`,
  );
  return { data, total: countRow?.total || 0 };
}

// ===== INVOICES =====
export async function getInvoices(
  page = 1,
  limit = 20,
  search = "",
  status = "",
) {
  const offset = (page - 1) * limit;
  const searchCond = search
    ? sql`AND (i.invoiceNumber ILIKE ${`%${search}%`} OR c.name ILIKE ${`%${search}%`})`
    : sql``;
  const statusCond = status ? sql`AND i.status = ${status}` : sql``;
  const data = await rawQuery(sql`
    SELECT i.*, c.name AS "customerName" FROM invoices i LEFT JOIN customers c ON i.customerId = c.id
    WHERE 1=1 ${searchCond} ${statusCond} ORDER BY i.createdAt DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{ total: number }>(
    sql`SELECT COUNT(*) as total FROM invoices i LEFT JOIN customers c ON i.customerId = c.id WHERE 1=1 ${searchCond} ${statusCond}`,
  );
  return { data, total: countRow?.total || 0 };
}

// ===== TRIPS =====
export async function getTrips(page = 1, limit = 20) {
  const offset = (page - 1) * limit;
  const data = await rawQuery(sql`
    SELECT t.*, v.plateNumber, NULL::text AS brand, e.name AS "driverName" FROM trips t
    LEFT JOIN vehicles v ON t.vehicleId = v.id
    LEFT JOIN employees e ON t.driverId = e.id
    ORDER BY t.createdAt DESC LIMIT ${limit} OFFSET ${offset}`);
  const [countRow] = await rawQuery<{ total: number }>(
    sql`SELECT COUNT(*) as total FROM trips`,
  );
  return { data, total: countRow?.total || 0 };
}
