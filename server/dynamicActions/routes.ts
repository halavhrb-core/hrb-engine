import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { recordAuditEvent } from "../auth/auditRecorder";
import {
  ACTION_PURPOSES,
  hashActionSecret,
  issueOpaqueAction,
  type ActionPurpose,
} from "../capabilities/dynamicCapabilityKernel";
import { renderQrSvg } from "../capabilities/qrSvg";
import { createContext } from "../_core/context";
import { resolveTenantId } from "../_core/tenant";
import { getDb } from "../db";

const actionTokenSchema = z.string().trim().regex(/^act_[A-Za-z0-9_-]{43}$/);
const issueSchema = z.object({
  purpose: z.enum(ACTION_PURPOSES),
  target: z.string().trim().min(1).max(1024),
  ttlSeconds: z.number().int().min(30).max(365 * 24 * 60 * 60),
  maxUses: z.number().int().min(1).max(1_000_000).optional(),
});

const consumeSchema = z.object({ token: actionTokenSchema });
const revokeSchema = z.object({ actionId: z.string().uuid() });

const ADMIN_ISSUE_PURPOSES = new Set<ActionPurpose>([
  "INVITE",
  "COUPON",
  "REFERRAL",
  "LOYALTY_REWARD",
]);

function noStore(res: Response) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

function mutationHeaderMatches(req: Request, expected: "issue" | "consume" | "revoke") {
  return req.header("x-hrb-action")?.trim().toLowerCase() === expected;
}

function stripProductionBearer(req: Request) {
  // Keep the same production policy as the user-session tRPC surface: a generic
  // bearer header cannot silently become a browser session substitute.
  if (process.env.NODE_ENV === "production" && process.env.HRB_ALLOW_BEARER_AUTH !== "true") {
    delete req.headers.authorization;
  }
}

async function authenticatedScope(req: Request, res: Response) {
  stripProductionBearer(req);
  const ctx = await createContext({ req, res });
  if (!ctx.user) return null;
  const tenantId = resolveTenantId(ctx.user);
  return { user: ctx.user, tenantId };
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return db;
}

function sendUnavailable(res: Response, status = 410) {
  noStore(res);
  return res.status(status).json({ ok: false, state: "UNAVAILABLE" });
}

async function activeTokenExists(token: string) {
  const db = await requireDb();
  const result = await db.execute(sql`
    SELECT 1 AS available
    FROM dynamic_action_tokens
    WHERE token_hash = ${hashActionSecret(token)}
      AND revoked_at IS NULL
      AND expires_at > now()
      AND usage_count < max_uses
    LIMIT 1
  `);
  return Boolean(result.rows[0]);
}

async function consumeAction(token: string, tenantId: string, userId: number) {
  const db = await requireDb();
  const consumptionId = randomUUID();
  const result = await db.execute(sql`
    WITH consumed AS (
      UPDATE dynamic_action_tokens
      SET usage_count = usage_count + 1,
          last_used_at = now(),
          updated_at = now()
      WHERE token_hash = ${hashActionSecret(token)}
        AND tenant_id = ${tenantId}
        AND revoked_at IS NULL
        AND expires_at > now()
        AND usage_count < max_uses
      RETURNING action_id, tenant_id, target_path, purpose, usage_count
    ), receipt AS (
      INSERT INTO dynamic_action_consumptions
        (consumption_id, action_id, tenant_id, consumed_by, use_number, result)
      SELECT ${consumptionId}::uuid, action_id, tenant_id, ${userId}, usage_count, 'ACCEPTED'
      FROM consumed
      RETURNING action_id
    )
    SELECT c.action_id AS "actionId", c.target_path AS target, c.purpose, c.usage_count AS "useNumber"
    FROM consumed c
    INNER JOIN receipt r ON r.action_id = c.action_id
    LIMIT 1
  `);
  return result.rows[0] as { actionId?: string; target?: string; purpose?: string; useNumber?: number } | undefined;
}

function actionUnavailableHtml() {
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HRB</title><body style="font-family:system-ui;margin:0;display:grid;place-items:center;min-height:100vh;background:#081426;color:#fff"><main style="max-width:440px;padding:28px;text-align:center"><h1>الرابط غير متاح</h1><p>انتهت صلاحية الإجراء أو تم استخدامه أو إلغاؤه.</p><a href="/" style="color:#8ab4ff">العودة إلى HRB</a></main></body></html>`;
}

function actionConfirmHtml(token: string) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>تنفيذ إجراء HRB</title></head><body style="font-family:system-ui;margin:0;display:grid;place-items:center;min-height:100vh;background:#081426;color:#fff"><main style="width:min(440px,calc(100% - 32px));padding:28px;border:1px solid #1e3a5f;border-radius:24px;background:#0e1d33;text-align:center;box-sizing:border-box"><div style="font-size:32px">◆</div><h1 style="font-size:24px">إجراء HRB آمن</h1><p style="color:#b7c5d9;line-height:1.8">أنت مسجل الدخول. اضغط متابعة لتنفيذ الإجراء مرة واحدة ثم الانتقال إلى وجهته داخل المنصة.</p><form method="post" action="/a/${token}"><button type="submit" style="width:100%;border:0;border-radius:14px;padding:14px;background:#1769ff;color:#fff;font-size:16px;font-weight:700">متابعة</button></form><a href="/command" style="display:inline-block;margin-top:16px;color:#8ab4ff">إلغاء والعودة لمركز الأوامر</a></main></body></html>`;
}

export function registerDynamicActionRoutes(app: Express) {
  // Anonymous resolution intentionally returns only AVAILABLE/UNAVAILABLE. It
  // never reveals tenant, purpose, target, issuer, usage or business metadata.
  app.get("/api/actions/status/:token", async (req, res) => {
    try {
      noStore(res);
      const token = actionTokenSchema.safeParse(req.params.token);
      if (!token.success) return sendUnavailable(res, 404);
      if (!(await activeTokenExists(token.data))) return sendUnavailable(res, 404);
      return res.status(200).json({ ok: true, state: "AVAILABLE", authenticationRequired: true });
    } catch {
      return sendUnavailable(res, 503);
    }
  });

  // QR rendering is local to HRB. No token is sent to an external QR provider.
  app.get("/api/actions/qr/:token.svg", async (req, res) => {
    try {
      noStore(res);
      const token = actionTokenSchema.safeParse(req.params.token);
      if (!token.success || !(await activeTokenExists(token.data))) return res.status(404).end();
      const href = `https://hrb.it.com/a/${token.data}`;
      res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
      return res.status(200).send(renderQrSvg(href));
    } catch {
      return res.status(503).end();
    }
  });

  // Canonical QR/action bridge. GET never consumes the token; it only verifies
  // the authenticated tenant and presents an explicit same-origin POST.
  app.get("/a/:token", async (req, res) => {
    try {
      noStore(res);
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
      const token = actionTokenSchema.safeParse(req.params.token);
      if (!token.success) return res.status(404).send(actionUnavailableHtml());
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.redirect(302, `/login?next=${encodeURIComponent(`/a/${token.data}`)}`);
      const db = await requireDb();
      const active = await db.execute(sql`
        SELECT 1 AS available
        FROM dynamic_action_tokens
        WHERE token_hash = ${hashActionSecret(token.data)}
          AND tenant_id = ${scope.tenantId}
          AND revoked_at IS NULL
          AND expires_at > now()
          AND usage_count < max_uses
        LIMIT 1
      `);
      if (!active.rows[0]) return res.status(410).send(actionUnavailableHtml());
      return res.status(200).send(actionConfirmHtml(token.data));
    } catch {
      return res.status(503).send(actionUnavailableHtml());
    }
  });

  app.post("/a/:token", async (req, res) => {
    try {
      noStore(res);
      const token = actionTokenSchema.safeParse(req.params.token);
      if (!token.success) return res.status(404).send(actionUnavailableHtml());
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.redirect(303, `/login?next=${encodeURIComponent(`/a/${token.data}`)}`);
      const row = await consumeAction(token.data, scope.tenantId, Number(scope.user.id));
      if (!row?.actionId || !row.target) return res.status(410).send(actionUnavailableHtml());
      await recordAuditEvent({
        action: "dynamic_action_consumed",
        entityType: "dynamic_action_token",
        entityId: row.actionId,
        userId: scope.user.id,
        tenantId: scope.tenantId,
        metadata: { purpose: row.purpose ?? "UNKNOWN", useNumber: Number(row.useNumber ?? 0), channel: "ACTION_BRIDGE" },
      });
      return res.redirect(303, row.target);
    } catch {
      return res.status(503).send(actionUnavailableHtml());
    }
  });

  app.post("/api/actions/issue", async (req, res) => {
    try {
      noStore(res);
      if (!mutationHeaderMatches(req, "issue")) return res.status(400).json({ ok: false, error: "HRB_ACTION_HEADER_REQUIRED" });
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      const parsed = issueSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ ok: false, error: "INVALID_ACTION_REQUEST" });
      if (ADMIN_ISSUE_PURPOSES.has(parsed.data.purpose) && scope.user.role !== "admin") {
        return res.status(403).json({ ok: false, error: "ADMIN_ACTION_ISSUER_REQUIRED" });
      }

      const issued = issueOpaqueAction({
        tenantId: scope.tenantId,
        purpose: parsed.data.purpose,
        target: parsed.data.target,
        ttlSeconds: parsed.data.ttlSeconds,
        maxUses: parsed.data.maxUses,
      });
      const actionId = randomUUID();
      const db = await requireDb();
      await db.execute(sql`
        INSERT INTO dynamic_action_tokens
          (action_id, tenant_id, purpose, target_path, token_hash, code_hash, issued_by,
           max_uses, usage_count, expires_at)
        VALUES
          (${actionId}, ${scope.tenantId}, ${issued.record.purpose}, ${issued.record.target},
           ${issued.record.tokenHash}, ${issued.record.codeHash}, ${Number(scope.user.id)},
           ${issued.record.maxUses}, 0, ${issued.record.expiresAt}::timestamptz)
      `);
      await recordAuditEvent({
        action: "dynamic_action_issued",
        entityType: "dynamic_action_token",
        entityId: actionId,
        userId: scope.user.id,
        tenantId: scope.tenantId,
        metadata: {
          purpose: issued.record.purpose,
          maxUses: issued.record.maxUses,
          expiresAt: issued.record.expiresAt,
          targetClass: "INTERNAL_HRB_ROUTE",
        },
      });

      return res.status(201).json({
        ok: true,
        actionId,
        token: issued.token,
        code: issued.code,
        href: issued.href,
        qrPayload: issued.qrPayload,
        qrSvgUrl: `/api/actions/qr/${issued.token}.svg`,
        expiresAt: issued.record.expiresAt,
        maxUses: issued.record.maxUses,
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "ACTION_ISSUE_FAILED";
      if (code.startsWith("ACTION_")) return res.status(400).json({ ok: false, error: code });
      return res.status(503).json({ ok: false, error: "ACTION_ISSUE_UNAVAILABLE" });
    }
  });

  app.post("/api/actions/consume", async (req, res) => {
    try {
      noStore(res);
      if (!mutationHeaderMatches(req, "consume")) return res.status(400).json({ ok: false, error: "HRB_ACTION_HEADER_REQUIRED" });
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      const parsed = consumeSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ ok: false, error: "INVALID_ACTION_TOKEN" });
      const row = await consumeAction(parsed.data.token, scope.tenantId, Number(scope.user.id));
      if (!row?.actionId || !row.target) return sendUnavailable(res);

      await recordAuditEvent({
        action: "dynamic_action_consumed",
        entityType: "dynamic_action_token",
        entityId: row.actionId,
        userId: scope.user.id,
        tenantId: scope.tenantId,
        metadata: { purpose: row.purpose ?? "UNKNOWN", useNumber: Number(row.useNumber ?? 0), channel: "API" },
      });
      return res.status(200).json({ ok: true, actionId: row.actionId, target: row.target });
    } catch {
      return res.status(503).json({ ok: false, error: "ACTION_CONSUME_UNAVAILABLE" });
    }
  });

  app.post("/api/actions/revoke", async (req, res) => {
    try {
      noStore(res);
      if (!mutationHeaderMatches(req, "revoke")) return res.status(400).json({ ok: false, error: "HRB_ACTION_HEADER_REQUIRED" });
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      const parsed = revokeSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ ok: false, error: "INVALID_ACTION_ID" });
      const db = await requireDb();
      const result = await db.execute(sql`
        UPDATE dynamic_action_tokens
        SET revoked_at = now(), revoked_by = ${Number(scope.user.id)}, updated_at = now()
        WHERE action_id = ${parsed.data.actionId}::uuid
          AND tenant_id = ${scope.tenantId}
          AND revoked_at IS NULL
          AND (issued_by = ${Number(scope.user.id)} OR ${scope.user.role === "admin"})
        RETURNING action_id
      `);
      const row = result.rows[0] as { action_id?: string } | undefined;
      if (!row?.action_id) return res.status(404).json({ ok: false, error: "ACTION_NOT_FOUND_OR_NOT_OWNED" });
      await recordAuditEvent({
        action: "dynamic_action_revoked",
        entityType: "dynamic_action_token",
        entityId: row.action_id,
        userId: scope.user.id,
        tenantId: scope.tenantId,
      });
      return res.status(200).json({ ok: true, actionId: row.action_id });
    } catch {
      return res.status(503).json({ ok: false, error: "ACTION_REVOKE_UNAVAILABLE" });
    }
  });
}
