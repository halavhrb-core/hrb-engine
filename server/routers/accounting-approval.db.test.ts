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
    await db.execute(sql`INSERT INTO tenant_registrations (tenant_id,legal_name,verification_status,verified_at,verified_by) VALUES (${TENANT},'Accounting Acceptance','VERIFIED',now(),'accounting-test') ON CONFLICT (tenant_id) DO UPDATE SET verification_status='VERIFIED',verified_at=now(),verified_by='accounting-test'`);
    await db.execute(sql`INSERT INTO tenant_subscriptions (tenant_id,plan_code,status,activated_at) VALUES (${TENANT},'FULL_PLATFORM','ACTIVE',now()) ON CONFLICT (tenant_id) DO UPDATE SET status='ACTIVE',activated_at=now()`);
    await db.execute(sql`INSERT INTO legal_data_admissions (tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence) VALUES (${TENANT},'APPROVED','ISO-ACCOUNTING-TEST','PN-TEST','DPA-TEST','RET-TEST','IR-TEST',true,false,'accounting-test',now(),'{}'::jsonb) ON CONFLICT (tenant_id) DO UPDATE SET status='APPROVED',isolation_revision='ISO-ACCOUNTING-TEST',privacy_notice_version='PN-TEST',dpa_version='DPA-TEST',retention_policy_version='RET-TEST',incident_response_version='IR-TEST',data_residency_reviewed=true,cross_border_processing=false,approved_by='accounting-test',approved_at=now()`);
    await db.execute(sql`DELETE FROM accounting_periods WHERE tenant_id=${TENANT}`);
    await db.execute(sql`INSERT INTO accounting_periods (tenant_id,name,start_date,end_date,status,created_at) VALUES (${TENANT},'Accounting Acceptance FY2026','2026-01-01','2026-12-31','open',now())`);
    const a = await db.execute(sql`INSERT INTO accounts (tenant_id,code,name,type,balance,is_active,created_at) VALUES (${TENANT},'1010','Cash','asset',0,true,${Date.now()}) RETURNING id`);
    const b = await db.execute(sql`INSERT INTO accounts (tenant_id,code,name,type,balance,is_active,created_at) VALUES (${TENANT},'4000','Revenue','revenue',0,true,${Date.now()}) RETURNING id`);
    debitId=Number((a.rows[0] as any).id); creditId=Number((b.rows[0] as any).id);
  });
  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE tenant_id=${TENANT})`);
    await db.execute(sql`DELETE FROM journal_entries WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM payments WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM invoices WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM cost_centers WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM accounts WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM accounting_periods WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM tenants WHERE id=${TENANT}`);
  });
  it("creates an atomic balanced entry using authoritative account identity", async () => {
    const { accountingRouter } = await import("./accounting");
    const creator=accountingRouter.createCaller(caller('acct-creator','creator@acceptance.invalid') as never);
    const result=await creator.createJournalEntry({date:'2026-08-15',description:'acceptance',lines:[
      {accountId:debitId,accountCode:'FORGED',accountName:'FORGED',debit:100,credit:0},
      {accountId:creditId,accountCode:'FORGED',accountName:'FORGED',debit:0,credit:100},
    ]});
    const lines=await db!.execute(sql`SELECT je.tenant_id, jl.account_code, jl.account_name FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id WHERE jl.entry_id=${result.id} ORDER BY jl.id`);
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
  it("serializes simultaneous cost-center identities case-insensitively", async () => {
    const {accountingRouter}=await import("./accounting");
    const a=accountingRouter.createCaller(caller('acct-creator','creator@acceptance.invalid') as never);
    const results=await Promise.allSettled([
      a.createCostCenter({code:"CC-RACE",name:"Concurrent Center"}),
      a.createCostCenter({code:"cc-race",name:"Different Name"}),
    ]);
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
    expect(results.filter(r=>r.status==="rejected")).toHaveLength(1);
    const rows=await db!.execute(sql`SELECT name FROM cost_centers WHERE tenant_id=${TENANT} AND lower(code)='cc-race'`);
    expect(rows.rows).toHaveLength(1);
    await expect(a.createCostCenter({code:"OTHER-CODE",name:String(rows.rows[0].name).toUpperCase()})).rejects.toMatchObject({code:"CONFLICT"});
  });
  it("excludes payments after the requested Riyadh business date", async () => {
    const {accountingBaselineRouter}=await import("./accountingBaseline");
    const a=accountingBaselineRouter.createCaller(caller('acct-creator','creator@acceptance.invalid') as never);
    const inv=await db!.execute(sql`INSERT INTO invoices(tenant_id,invoicenumber,amount,tax,status,createdat,duedate) VALUES(${TENANT},'ACCT-AGING-CUTOFF',100,0,'sent','2026-08-01','2026-08-01') RETURNING id`);
    const id=Number(inv.rows[0].id);
    const early=Date.parse("2026-08-15T20:59:59Z");
    const late=Date.parse("2026-08-15T21:00:00Z");
    for(const [external,amount,paidAt] of [["aging-early",30,early],["aging-late",70,late]] as const){
      await db!.execute(sql`INSERT INTO payments(tenant_id,invoice_id,external_id,amount,currency,payment_method,payment_status,paid_at,created_at,updated_at) VALUES(${TENANT},${id},${external},${amount},'SAR','cash','PAID',${paidAt},${paidAt},${paidAt})`);
    }
    expect((await a.receivablesAging({asOf:"2026-08-15"})).totalOutstanding).toBe(70);
    expect((await a.receivablesAging({asOf:"2026-08-16"})).totalOutstanding).toBe(0);
  });
});