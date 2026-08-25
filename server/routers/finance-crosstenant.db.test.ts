/**
 * Cross-tenant admission proof for the finance and settings routers.
 *
 * These four routers sit behind the legal-data admission gate with the reason
 * recorded in server/_core/trpc.ts: "not yet covered by an executing cross-tenant
 * test. They stay closed until they are." This file is that test, written to the
 * same standard already applied to the logistics sector — a real PostgreSQL
 * database, two tenants holding deliberately identical rows, and assertions that
 * each caller sees only its own.
 *
 * Reading the queries is not enough to open a gate. `aiProviders.update` binds
 * `AND tenant_id = ${tenantId}` on a continuation line, so a text scan reports it
 * as unfiltered; conversely a scan cannot tell whether a filtered-looking query
 * receives the caller's tenant or a default. Only execution settles it, which is
 * why the gate's exit condition demands a test and not an inspection.
 *
 * Skips when DATABASE_URL is absent so the unit suite stays hermetic, and removes
 * every row it creates.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const RUN = DB_URL.startsWith("postgres");
const d = RUN ? describe : describe.skip;

const TENANT_A = "finance-isolation-a";
const TENANT_B = "finance-isolation-b";

/** Only the fields the routers read. Grants nothing the real context would not. */
function callerFor(tenantId: string): { ctx: { user: User } } {
  return {
    ctx: {
      user: {
        id: tenantId === TENANT_A ? 9_101 : 9_102,
        openId: `fin-test:${tenantId}`,
        role: "admin",
        tenantId,
        status: "active",
      } as unknown as User,
    },
  };
}

let db: Awaited<ReturnType<typeof import("../db").getDb>>;
const cleanup: { table: string; id: number }[] = [];

/** Colliding values on purpose: a leak cannot pass by looking different. */
const SHARED_ACCOUNT_CODE = "9911";
const SHARED_ACCOUNT_NAME = "حساب اختبار العزل";
const SHARED_PROVIDER_NAME = "مزود اختبار العزل";
const SHARED_KEY_NAME = "مفتاح اختبار العزل";

d("cross-tenant admission — finance and settings routers, real database", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");

    for (const t of [TENANT_A, TENANT_B]) {
      await db.execute(sql`
        INSERT INTO tenants (id, name, plan, is_active)
        VALUES (${t}, ${t}, 'full_platform', true)
        ON CONFLICT (id) DO NOTHING`);
      await db.execute(sql`
        INSERT INTO tenant_registrations (tenant_id, legal_name, verification_status, verified_at, verified_by)
        VALUES (${t}, ${t}, 'VERIFIED', now(), 'finance-isolation-test')
        ON CONFLICT (tenant_id) DO UPDATE SET verification_status='VERIFIED', verified_at=now(), verified_by='finance-isolation-test'`);
      await db.execute(sql`
        INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, activated_at)
        VALUES (${t}, 'FULL_PLATFORM', 'ACTIVE', now())
        ON CONFLICT (tenant_id) DO UPDATE SET status='ACTIVE', activated_at=now()`);
      await db.execute(sql`
        INSERT INTO legal_data_admissions
          (tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence)
        VALUES (${t},'APPROVED','ISO-FINANCE-TEST','PN-TEST','DPA-TEST','RET-TEST','IR-TEST',true,false,'finance-isolation-test',now(),'{}'::jsonb)
        ON CONFLICT (tenant_id) DO UPDATE SET status='APPROVED',isolation_revision='ISO-FINANCE-TEST',privacy_notice_version='PN-TEST',dpa_version='DPA-TEST',retention_policy_version='RET-TEST',incident_response_version='IR-TEST',data_residency_reviewed=true,cross_border_processing=false,approved_by='finance-isolation-test',approved_at=now()`);
    }

    for (const t of [TENANT_A, TENANT_B]) {
      const acc = await db.execute(sql`
        INSERT INTO accounts (tenant_id, code, name, type, balance, is_active, created_at)
        VALUES (${t}, ${SHARED_ACCOUNT_CODE}, ${SHARED_ACCOUNT_NAME}, 'asset', 0, true, ${Date.now()})
        RETURNING id`);
      cleanup.push({
        table: "accounts",
        id: Number((acc as unknown as { rows: { id: number }[] }).rows[0].id),
      });

      const prov = await db.execute(sql`
        INSERT INTO ai_providers (tenant_id, name, provider_type, model_id, is_active)
        VALUES (${t}, ${SHARED_PROVIDER_NAME}, 'openai', 'gpt-4o-mini', true)
        RETURNING id`);
      cleanup.push({
        table: "ai_providers",
        id: Number((prov as unknown as { rows: { id: number }[] }).rows[0].id),
      });

      const key = await db.execute(sql`
        INSERT INTO api_keys (tenant_id, name, key_hash, key_prefix, key_hint, scopes, is_active)
        VALUES (${t}, ${SHARED_KEY_NAME}, ${`hash-${t}`}, ${`hrb-${t}`.slice(0, 12)}, ${"...abcd"}, ${JSON.stringify(["read"])}::jsonb, true)
        RETURNING id`);
      cleanup.push({
        table: "api_keys",
        id: Number((key as unknown as { rows: { id: number }[] }).rows[0].id),
      });
    }
  });

  afterAll(async () => {
    if (!db) return;
    // Deleted per table explicitly: a table name cannot be a bound parameter.
    const ids = (table: string) => cleanup.filter(r => r.table === table).map(r => r.id);
    for (const id of ids("accounts")) await db.execute(sql`DELETE FROM accounts WHERE id = ${id}`);
    for (const id of ids("ai_providers")) await db.execute(sql`DELETE FROM ai_providers WHERE id = ${id}`);
    for (const id of ids("api_keys")) await db.execute(sql`DELETE FROM api_keys WHERE id = ${id}`);
    for (const t of [TENANT_A, TENANT_B]) {
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id = ${t}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id = ${t}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id = ${t}`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${t}`);
    }
  });

  it("chartOfAccounts.list returns only the caller's accounts", async () => {
    const { chartOfAccountsRouter } = await import("./chartOfAccounts");

    const a = await chartOfAccountsRouter.createCaller(callerFor(TENANT_A).ctx as never).list({});
    const b = await chartOfAccountsRouter.createCaller(callerFor(TENANT_B).ctx as never).list({});

    const rowsOf = (r: unknown) => (Array.isArray(r) ? r : (r as { data?: unknown[] }).data ?? []) as { id: number; tenantId?: string; tenant_id?: string }[];
    const idsA = rowsOf(a).map(x => x.id);
    const idsB = rowsOf(b).map(x => x.id);

    expect(idsA.length).toBeGreaterThan(0);
    expect(idsB.length).toBeGreaterThan(0);
    expect(idsA.some(id => idsB.includes(id))).toBe(false);

    for (const row of rowsOf(a)) {
      expect(row.tenantId ?? row.tenant_id).toBe(TENANT_A);
    }
  });

  it("aiProviders.list returns only the caller's providers", async () => {
    const { aiProvidersRouter } = await import("./aiProviders");

    const a = await aiProvidersRouter.createCaller(callerFor(TENANT_A).ctx as never).list();
    const b = await aiProvidersRouter.createCaller(callerFor(TENANT_B).ctx as never).list();

    const rowsOf = (r: unknown) => (Array.isArray(r) ? r : (r as { providers?: unknown[] }).providers ?? []) as { id: number }[];
    const idsA = rowsOf(a).map(x => x.id);
    const idsB = rowsOf(b).map(x => x.id);

    expect(idsA.length).toBeGreaterThan(0);
    expect(idsB.length).toBeGreaterThan(0);
    expect(idsA.some(id => idsB.includes(id))).toBe(false);
  });

  it("aiProviders.update cannot reach a provider owned by another tenant", async () => {
    const { aiProvidersRouter } = await import("./aiProviders");
    const foreignId = cleanup.filter(r => r.table === "ai_providers").map(r => r.id)[1];

    await aiProvidersRouter
      .createCaller(callerFor(TENANT_A).ctx as never)
      .update({ id: foreignId, is_active: false })
      .catch(() => undefined);

    const after = await db!.execute(
      sql`SELECT is_active FROM ai_providers WHERE id = ${foreignId}`,
    );
    const stillActive = (after as unknown as { rows: { is_active: boolean }[] }).rows[0]?.is_active;
    expect(stillActive).toBe(true);
  });

  it("apiKeys.list returns only the caller's keys and never a key hash", async () => {
    const { apiKeysRouter } = await import("./apiKeys");

    const a = await apiKeysRouter.createCaller(callerFor(TENANT_A).ctx as never).list();
    const b = await apiKeysRouter.createCaller(callerFor(TENANT_B).ctx as never).list();

    const rowsOf = (r: unknown) => (Array.isArray(r) ? r : (r as { keys?: unknown[] }).keys ?? []) as Record<string, unknown>[];
    const idsA = rowsOf(a).map(x => Number(x.id));
    const idsB = rowsOf(b).map(x => Number(x.id));

    expect(idsA.length).toBeGreaterThan(0);
    expect(idsA.some(id => idsB.includes(id))).toBe(false);

    // A leaked hash would let a caller mint requests as the tenant.
    for (const row of rowsOf(a)) {
      expect(row.keyHash ?? row.key_hash).toBeUndefined();
    }
  });

  it("accounting.getAccounts and getJournalEntries return only the caller's rows", async () => {
    // accounting was almost admitted on a reading of its 36 tenant references. The
    // guard test caught that no executing test mentioned it, which is the whole
    // point of requiring proof: the router had never been run under two tenants.
    const { accountingRouter } = await import("./accounting");

    const accA = await accountingRouter.createCaller(callerFor(TENANT_A).ctx as never).getAccounts({});
    const accB = await accountingRouter.createCaller(callerFor(TENANT_B).ctx as never).getAccounts({});

    const idsOf = (r: unknown) => (r as { id: number }[]).map(x => Number(x.id));
    const a = idsOf(accA);
    const b = idsOf(accB);

    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    expect(a.some(id => b.includes(id))).toBe(false);

    for (const row of accA as { tenant_id?: string; tenantId?: string }[]) {
      expect(row.tenant_id ?? row.tenantId).toBe(TENANT_A);
    }

    // Journal entries carry the ledger itself; a leak here would disclose another
    // company's books, which is the most consequential disclosure on the platform.
    const jeA = await accountingRouter.createCaller(callerFor(TENANT_A).ctx as never).getJournalEntries({ limit: 50 });
    for (const row of jeA as { tenant_id?: string }[]) {
      expect(row.tenant_id).toBe(TENANT_A);
    }
  });

  it("accounting.getJournalEntry refuses another tenant's entry by id", async () => {
    const { accountingRouter } = await import("./accounting");

    // An entry owned by tenant B, reached by id from tenant A. Guessing an id is
    // trivial when ids are sequential, so the tenant predicate is what stops it.
    const inserted = await db!.execute(sql`
      INSERT INTO journal_entries (tenant_id, entry_number, date, description, type, status, total_debit, total_credit, created_at)
      VALUES (${TENANT_B}, ${"JE-ISO-9911"}, ${"2026-08-15"}, ${"قيد اختبار العزل"}, 'manual', 'draft', 0, 0, ${Date.now()})
      RETURNING id`);
    const foreignEntryId = Number((inserted as unknown as { rows: { id: number }[] }).rows[0].id);

    try {
      const result = await accountingRouter
        .createCaller(callerFor(TENANT_A).ctx as never)
        .getJournalEntry({ id: foreignEntryId })
        .catch(() => ({ entry: null, lines: [] }));

      expect((result as { entry: unknown }).entry).toBeNull();
      expect((result as { lines: unknown[] }).lines).toHaveLength(0);
    } finally {
      await db!.execute(sql`DELETE FROM journal_entries WHERE id = ${foreignEntryId}`);
    }
  });

  it("a caller with no tenant is refused rather than served the default tenant", async () => {
    const { chartOfAccountsRouter } = await import("./chartOfAccounts");
    const noTenant = {
      user: { id: 9_109, openId: "fin-test:none", role: "admin", tenantId: "default", status: "active" } as unknown as User,
    };

    await expect(
      chartOfAccountsRouter.createCaller(noTenant as never).list({}),
    ).rejects.toThrow();
  });
});
