import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';

const hash = bcrypt.hashSync('a@a123456A', 12);
const db = await mysql.createConnection('mysql://hrb:hrb_test_2026@localhost:3306/hrb_db');
await db.execute('UPDATE users SET passwordHash=? WHERE email=?', [hash, 'ferad@halavhrb.com']);
const [rows] = await db.execute('SELECT id, email, role, tenantId, status, LENGTH(passwordHash) as hashLen FROM users WHERE email=?', ['ferad@halavhrb.com']);
console.log('Admin updated:', JSON.stringify(rows[0]));
await db.end();
