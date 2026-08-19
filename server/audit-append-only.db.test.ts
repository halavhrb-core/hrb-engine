import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';

const DB_URL = process.env.DATABASE_URL ?? '';
const d = DB_URL.startsWith('postgres') ? describe : describe.skip;

d('audit_trail append-only schema gate', () => {
  it('accepts an insert and rejects update/delete at the database boundary', async () => {
    const { getDb } = await import('./db');
    const db = await getDb();
    if (!db) throw new Error('test database unavailable');
    const tenantId = `audit-append-only-${Date.now().toString(36)}`;
    const inserted = await db.execute(sql`
      INSERT INTO audit_trail (tenant_id, actor_id, action, entity_type, entity_id, new_value)
      VALUES (${tenantId}, 'schema-gate', 'append_only_test', 'audit_trail', ${tenantId}, ${JSON.stringify({ synthetic: true })}::jsonb)
      RETURNING id
    `);
    const id = Number((inserted.rows as { id: number }[])[0]?.id);
    expect(id).toBeGreaterThan(0);
    const expectAppendOnlyRejection = async (operation: Promise<unknown>) => {
      try {
        await operation;
        throw new Error('EXPECTED_APPEND_ONLY_REJECTION');
      } catch (error) {
        const causeMessage = error instanceof Error && error.cause instanceof Error ? error.cause.message : '';
        expect(`${error instanceof Error ? error.message : ''} ${causeMessage}`).toMatch(/append-only|forbidden/i);
      }
    };
    await expectAppendOnlyRejection(db.execute(sql`UPDATE audit_trail SET action = 'tampered' WHERE id = ${id}`));
    await expectAppendOnlyRejection(db.execute(sql`DELETE FROM audit_trail WHERE id = ${id}`));
  });
});
