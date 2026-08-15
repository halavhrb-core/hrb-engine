/** DB-backed accounting integrity proof. Skips without PostgreSQL. */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
const DB_URL = process.env.DATABASE_URL ?? "";
const d = DB_URL.startsWith("postgres") ? describe : describe.skip;
const TENANT = "acct-acceptance";
let db: Awaited<ReturnType<typeof import("../db").getDb>>;
let debitId = 0;
let creditId = 0;
function caller(openId: string, email: string) {
  return { user: { id: openId.endsWith('approver') ? 9202 : 9201, openId, email, role: 'admin', tenantId: TENANT, status: 'active' } as unknown as User };
}
d("accounting integrity — real PostgreSQL", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db"); db = await getDb(); if (!db) throw new Error('database unavailable');
    await db.execute(sql`INSERT INTO tenants (id,name,plan,is_active) VALUES (${TENANT},'Accounting Acceptance','full_platform',true) ON CONFLICT (id) DO NOTHING`);
    const a = await db.execute(sql`INSERT INTO accounts (tenant_id,code,name,type,balance,is_active,created_at) VALUES (${TENANT},'1010','Cash','asset',0,true,${Date.now()}) RETURNING id`);
    const b = await db.execute(sql`INSERT INTO accounts (tenant_id,code,name,type,balance,is_active,created_at) VALUES (${TENANT},'4000','Revenue','revenue',0,true,${Date.now()}) RETURNING id`);
    debitId=Number((a.rows[0] as any).id); creditId=Number((b.rows[0] as any).id);
  });
  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM journal_lines WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM journal_entries WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM accounts WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM tenants WHERE id=${TENANT}`);
  });
  it("creates an atomic balanced entry using authoritative account identity", async () => {
    const { accountingRouter } = await import("./accounting");
    const creator=accountingRouter.createCaller(caller('acct-creator','creator@acceptance.invalid') as never);
    const result=await creator.createJournalEntry({date:'2026-08-15',description:'acceptance',lines:[
      {accountId:debitId,accountCode:'FORGED',accountName:'FORGED',debit:100,credit:0},
      {accountId:creditId,accountCode:'FORGED',accountName:'FORGED',debit:0,credit:100},
    ]});
    const lines=await db!.execute(sql`SELECT tenant_id,account_code,account_name FROM journal_lines WHERE entry_id=${result.id} ORDER BY id`);
    expect(lines.rows).toHaveLength(2);
    expect(lines.rows.map((r:any)=>r.tenant_id)).toEqual([TENANT,TENANT]);
    expect(lines.rows.map((r:any)=>r.account_code)).toEqual(['1010','4000']);
  });
  it("rejects invalid/unbalanced writes before creating a header", async () => {
    const { accountingRouter } = await import("./accounting");
    const creator=accountingRouter.createCaller(caller('acct-creator','creator@acceptance.invalid') as never);
    const before=Number((await db!.execute(sql`SELECT count(*)::int AS c FROM journal_entries WHERE tenant_id=${TENANT}`)).rows[0].c);
    await expect(creator.createJournalEntry({date:'2026-08-15',description:'bad',lines:[
      {accountId:debitId,accountCode:'x',accountName:'x',debit:100,credit:0},
      {accountId:999999999,accountCode:'x',accountName:'x',debit:0,credit:100},
    ]})).rejects.toThrow();
    const after=Number((await db!.execute(sql`SELECT count(*)::int AS c FROM journal_entries WHERE tenant_id=${TENANT}`)).rows[0].c);
    expect(after).toBe(before);
  });
  it("enforces maker-checker approval before posting", async () => {
    const { accountingRouter } = await import("./accounting");
    const creator=accountingRouter.createCaller(caller('acct-creator','creator@acceptance.invalid') as never);
    const approver=accountingRouter.createCaller(caller('acct-approver','approver@acceptance.invalid') as never);
    const entry=await creator.createJournalEntry({date:'2026-08-15',description:'maker-checker',lines:[
      {accountId:debitId,accountCode:'1010',accountName:'Cash',debit:55,credit:0},
      {accountId:creditId,accountCode:'4000',accountName:'Revenue',debit:0,credit:55},
    ]});
    await expect(creator.postJournalEntry({id:entry.id})).rejects.toThrow();
    await expect(creator.approveJournalEntry({id:entry.id})).rejects.toThrow();
    await approver.approveJournalEntry({id:entry.id});
    await creator.postJournalEntry({id:entry.id});
    const row=(await db!.execute(sql`SELECT status,approved_by,approved_at FROM journal_entries WHERE id=${entry.id}`)).rows[0] as any;
    expect(row.status).toBe('posted'); expect(row.approved_by).toBe('approver@acceptance.invalid'); expect(row.approved_at).toBeTruthy();
  });
});
