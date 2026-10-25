import type express from "express";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { createContext } from "../_core/context";
import { getDb } from "../db";
import {
  JOURNEY_EVENT_TYPES,
  JOURNEY_REASON_CODES,
  ONBOARDING_PAGE_CODES,
  JourneyTelemetryPolicyError,
  resolveJourneyEvent,
  summarizeJourneyVisit,
  type StoredJourneyEvent,
} from "./journeyTelemetryPolicy";

const eventInput = z.object({
  visitId: z.string().uuid(),
  pageCode: z.enum(ONBOARDING_PAGE_CODES),
  sequence: z.number().int().min(1).max(1000),
  eventType: z.enum(JOURNEY_EVENT_TYPES),
  reasonCode: z.enum(JOURNEY_REASON_CODES).nullable().default(null),
}).strict();

function detailRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function storedEvent(row: Record<string, unknown>, visitId: string): StoredJourneyEvent {
  const detail = detailRecord(row.detail);
  return {
    visitId,
    actorId: Number(row.actor_id),
    pageCode: z.enum(ONBOARDING_PAGE_CODES).parse(detail.pageCode),
    sequence: z.number().int().parse(detail.sequence),
    eventType: z.enum(JOURNEY_EVENT_TYPES).parse(detail.eventType),
    reasonCode: detail.reasonCode == null ? null : z.enum(JOURNEY_REASON_CODES).parse(detail.reasonCode),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

async function verifiedOwner(req: express.Request, res: express.Response) {
  const context = await createContext({ req, res });
  const user = context.user;
  if (!user || user.role !== "admin" || !user.tenantId) return null;
  return { actorId: Number(user.id), tenantId: String(user.tenantId) };
}

export function registerOnboardingJourneyTelemetry(app: express.Express) {
  app.post("/api/onboarding/journey-events", async (req, res) => {
    try {
      const owner = await verifiedOwner(req, res);
      if (!owner) { res.status(401).json({ error: "VERIFIED_BUSINESS_OWNER_REQUIRED" }); return; }
      const input = eventInput.parse(req.body);
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "DATABASE_UNAVAILABLE" }); return; }
      const receipt = await db.transaction(async tx => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${owner.tenantId}), hashtext(${'ONBOARDING_PAGE_VISIT:' + input.visitId}))`);
        const prior = await tx.execute(sql`
          SELECT actor_id, created_at, detail
          FROM business_onboarding_audit_log
          WHERE tenant_id = ${owner.tenantId}
            AND actor_id = ${owner.actorId}
            AND action = 'ONBOARDING_PAGE_EVENT'
            AND subject_ref = ${input.visitId}
          ORDER BY id ASC
        `);
        const stored = (prior.rows as Array<Record<string, unknown>>).map(row => storedEvent(row, input.visitId));
        const candidate = { ...input, actorId: owner.actorId };
        const decision = resolveJourneyEvent(stored, candidate);
        if (decision.kind === "REPLAY") return { ...decision.event, reused: true as const };
        const inserted = await tx.execute(sql`
          INSERT INTO business_onboarding_audit_log
            (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
          VALUES
            (${owner.tenantId}, 'ONBOARDING_PAGE_EVENT', ${owner.actorId}, ${randomUUID()},
             'ONBOARDING_PAGE_VISIT', ${input.visitId},
             ${JSON.stringify({ pageCode: input.pageCode, sequence: input.sequence, eventType: input.eventType, reasonCode: input.reasonCode })}::jsonb)
          RETURNING created_at
        `);
        const createdAt = new Date(String(inserted.rows[0]?.created_at)).toISOString();
        return { ...candidate, createdAt, reused: false as const };
      });
      res.status(receipt.reused ? 200 : 201).json(receipt);
    } catch (error) {
      if (error instanceof JourneyTelemetryPolicyError) { res.status(409).json({ error: error.code }); return; }
      if (error instanceof z.ZodError) { res.status(400).json({ error: "INVALID_JOURNEY_EVENT" }); return; }
      res.status(500).json({ error: "JOURNEY_EVENT_NOT_RECORDED" });
    }
  });

  app.get("/api/onboarding/journey-events", async (req, res) => {
    try {
      const owner = await verifiedOwner(req, res);
      if (!owner) { res.status(401).json({ error: "VERIFIED_BUSINESS_OWNER_REQUIRED" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "DATABASE_UNAVAILABLE" }); return; }
      // Select complete visits, not an arbitrary tail of event rows. A row limit can
      // cut away STARTED while retaining later events and make the whole readback
      // fail. The ranked visit boundary keeps every selected visit resumable.
      const result = await db.execute(sql`
        WITH ranked_visits AS (
          SELECT subject_ref, MAX(id) AS latest_id,
            ROW_NUMBER() OVER (ORDER BY MAX(id) DESC) AS visit_rank,
            COUNT(*) OVER () AS total_visits
          FROM business_onboarding_audit_log
          WHERE tenant_id = ${owner.tenantId}
            AND actor_id = ${owner.actorId}
            AND action = 'ONBOARDING_PAGE_EVENT'
          GROUP BY subject_ref
        ), recent_visits AS (
          SELECT subject_ref, latest_id, total_visits
          FROM ranked_visits
          WHERE visit_rank <= 20
        )
        SELECT audit.subject_ref, audit.actor_id, audit.created_at, audit.detail,
          recent.latest_id, recent.total_visits
        FROM business_onboarding_audit_log audit
        INNER JOIN recent_visits recent ON recent.subject_ref = audit.subject_ref
        WHERE audit.tenant_id = ${owner.tenantId}
          AND audit.actor_id = ${owner.actorId}
          AND audit.action = 'ONBOARDING_PAGE_EVENT'
        ORDER BY recent.latest_id DESC, audit.id ASC
      `);
      const grouped = new Map<string, StoredJourneyEvent[]>();
      for (const row of result.rows as Array<Record<string, unknown>>) {
        const visitId = String(row.subject_ref);
        const items = grouped.get(visitId) ?? [];
        items.push(storedEvent(row, visitId)); grouped.set(visitId, items);
      }
      const visits = [...grouped.values()].map(summarizeJourneyVisit)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      const totalVisits = Number((result.rows[0] as Record<string, unknown> | undefined)?.total_visits ?? 0);
      res.json({
        visits,
        truncated: totalVisits > 20,
        visitLimit: 20,
        rawUrlsStored: false,
        freeTextReasonsStored: false,
      });
    } catch {
      res.status(500).json({ error: "JOURNEY_READBACK_FAILED" });
    }
  });
}

