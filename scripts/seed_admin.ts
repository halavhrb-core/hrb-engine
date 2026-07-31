import bcrypt from 'bcryptjs';
import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { users } from '../drizzle/schema';
import { eq } from 'drizzle-orm';

const conn = await mysql.createConnection(
  process.env.DATABASE_URL || 'mysql://hrb:hrb_test_2026@localhost:3306/hrb_db'
);
const db = drizzle(conn);

const hash = bcrypt.hashSync('a@a123456A', 12);

// Upsert super admin
const existing = await db.select().from(users).where(eq(users.email, 'ferad@halavhrb.com'));

if (existing.length > 0) {
  await db.update(users)
    .set({ passwordHash: hash, role: 'admin', tenantId: 'halavhrb-core', status: 'active' })
    .where(eq(users.email, 'ferad@halavhrb.com'));
  console.log('Updated existing admin:', existing[0].id);
} else {
  await db.insert(users).values({
    openId: 'superadmin-ferad-001',
    name: 'Ferad - Super Admin',
    email: 'ferad@halavhrb.com',
    loginMethod: 'password',
    role: 'admin',
    tenantId: 'halavhrb-core',
    status: 'active',
    passwordHash: hash,
  });
  console.log('Created new super admin');
}

const [result] = await db.select().from(users).where(eq(users.email, 'ferad@halavhrb.com'));
console.log('Admin record:', { id: result.id, email: result.email, role: result.role, tenantId: result.tenantId, hashLen: result.passwordHash?.length });

await conn.end();
