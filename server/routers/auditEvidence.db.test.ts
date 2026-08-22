/** DB-backed proof for audit evidence writers. Skips without PostgreSQL. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const d = DB_URL.startsWith("postgres") ? describe : describe.skip;
const TENANT_A = "audit-evidence-a";
const TENANT_B = "audit-evidence-b";
let db: Awaited<ReturnType<typeof import("../db").getDb>>;

function caller(tenantId: string, id: number) {
  return {
    user: {
      id,
      openId: `audit-${id}`,
      email: `audit-${id}@acceptance.invalid`,
      role: "admin",
      tenantId,
      status: "active",
    } as unknown as User,
  };
}

d("audit evidence writers — real PostgreSQL", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");
    await db.execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES
        (${TENANT_A}, 'Audit Evidence A', 'full_platform', true),
        (${TENANT_B}, 'Audit Evidence B', 'full_platform', true)
      ON CONFLICT (id) DO NOTHING
    `);
  });

  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM pending_events WHERE tenant_id IN (${TENANT_A}, ${TENANT_B})`);
    await db.execute(sql`DELETE FROM reconciliation_items WHERE tenant_id IN (${TENANT_A}, ${TENANT_B})`);
    await db.execute(sql`DELETE FROM tenants WHERE id IN (${TENANT_A}, ${TENANT_B})`);
  });

  it("isolates reconciliation rows and attributes resolution to the authenticated actor", async () => {
    const { auditEvidenceRouter } = await import("./auditEvidence");
    const a = auditEvidenceRouter.createCaller(caller(TENANT_A, 9301) as never);
    const b = auditEvidenceRouter.createCaller(caller(TENANT_B, 9302) as never);

    const aItem = await a.createReconciliation({ bankAccountRef: "A-BANK", amount: 120.5, currency: "SAR" });
    await b.createReconciliation({ bankAccountRef: "B-BANK", amount: 44, currency: "SAR" });

    const aRows = await a.listReconciliation();
    expect(aRows).toHaveLength(1);
    expect((aRows[0] as any).tenant_id).toBe(TENANT_A);
    expect((aRows[0] as any).bank_account_ref).toBe("A-BANK");

    await expect(b.resolveReconciliation({ id: Number(aItem.id) })).rejects.toThrow();
    await a.explainReconciliation({ id: Number(aItem.id), explanation: "مطابقة مؤقتة موثقة" });
    const resolved = await a.resolveReconciliation({ id: Number(aItem.id) });
    expect(resolved.status).toBe("resolved");
    expect(Number(resolved.resolved_by)).toBe(9301);

    const row = (await db!.execute(sql`
      SELECT tenant_id, status, resolved_by, resolved_at
      FROM reconciliation_items WHERE id = ${Number(aItem.id)}
    `)).rows[0] as any;
    expect(row.tenant_id).toBe(TENANT_A);
    expect(row.status).toBe("resolved");
    expect(Number(row.resolved_by)).toBe(9301);
    expect(row.resolved_at).toBeTruthy();
  });

  it("keeps pending-event state transitions tenant-scoped and requires a posted reference", async () => {
    const { auditEvidenceRouter } = await import("./auditEvidence");
    const a = auditEvidenceRouter.createCaller(caller(TENANT_A, 9301) as never);
    const b = auditEvidenceRouter.createCaller(caller(TENANT_B, 9302) as never);

    const event = await a.createPendingEvent({
      eventType: "manual",
      summary: "واقعة تحتاج توثيقاً",
      amount: 75,
      currency: "SAR",
    });

    await expect(b.postPendingEvent({ id: Number(event.id), resolvedRef: "JE-BAD" })).rejects.toThrow();
    await a.markPendingEventNeedsDocument({ id: Number(event.id) });
    const posted = await a.postPendingEvent({ id: Number(event.id), resolvedRef: "JE-2026-001" });
    expect(posted.status).toBe("posted");

    const row = (await db!.execute(sql`
      SELECT tenant_id, status, resolved_ref, resolved_at
      FROM pending_events WHERE id = ${Number(event.id)}
    `)).rows[0] as any;
    expect(row.tenant_id).toBe(TENANT_A);
    expect(row.status).toBe("posted");
    expect(row.resolved_ref).toBe("JE-2026-001");
    expect(row.resolved_at).toBeTruthy();
  });

  it("refuses to create a voice-derived pending event without a completed consented recording reference", async () => {
    const { auditEvidenceRouter } = await import("./auditEvidence");
    const a = auditEvidenceRouter.createCaller(caller(TENANT_A, 9301) as never);
    await expect(a.createPendingEvent({
      eventType: "voice",
      summary: "صوت غير مثبت",
      currency: "SAR",
    })).rejects.toThrow("مرجع التسجيل الصوتي مطلوب");
  });

  it("contains no numeric tenant/user fallback from the rescued routers", () => {
    const source = readFileSync(new URL("./auditEvidence.ts", import.meta.url), "utf8");
    expect(source).not.toContain("tenantId ?? 1");
    expect(source).not.toContain("userId ?? 1");
    expect(source).not.toContain("tenant_id = 'default'");
  });
});
