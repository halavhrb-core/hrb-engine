import { createHash, randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { recordAuditEvent } from "../auth/auditRecorder";
import { calculateEarnedPoints, type VipTier } from "../capabilities/dynamicCapabilityKernel";
import { createContext } from "../_core/context";
import { resolveTenantId } from "../_core/tenant";
import { getDb } from "../db";

const subjectTypeSchema = z.enum(["CUSTOMER", "EMPLOYEE", "PARTNER", "INDIVIDUAL"]);
const subjectRefSchema = z.string().trim().regex(/^[A-Za-z0-9._:-]{1,128}$/);
const sourceRefSchema = z.string().trim().regex(/^[A-Za-z0-9._:-]{1,128}$/);

const programSchema = z.object({
  status: z.enum(["ACTIVE", "PAUSED"]),
  minorUnitsPerPoint: z.number().int().min(1).max(1_000_000_000),
  multiplierBps: z.number().int().min(0).max(100_000).default(10_000),
  maxPointsPerEvent: z.number().int().min(0).max(10_000_000).nullable().default(null),
  silverThreshold: z.number().int().min(0).max(1_000_000_000),
  goldThreshold: z.number().int().min(1).max(1_000_000_000),
  vipThreshold: z.number().int().min(2).max(1_000_000_000),
}).superRefine((value, ctx) => {
  if (!(value.silverThreshold < value.goldThreshold && value.goldThreshold < value.vipThreshold)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "LOYALTY_TIERS_INVALID" });
  }
});

const earnSchema = z.object({
  subjectType: subjectTypeSchema,
  subjectRef: subjectRefSchema,
  eligibleAmountMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  sourceRef: sourceRefSchema,
});

const redeemSchema = z.object({
  subjectType: subjectTypeSchema,
  subjectRef: subjectRefSchema,
  points: z.number().int().min(1).max(10_000_000),
  sourceRef: sourceRefSchema,
});

type Program = {
  status: "ACTIVE" | "PAUSED";
  minorUnitsPerPoint: number;
  multiplierBps: number;
  maxPointsPerEvent: number | null;
  silverThreshold: number;
  goldThreshold: number;
  vipThreshold: number;
};

const DEFAULT_PROGRAM: Program = {
  status: "PAUSED",
  minorUnitsPerPoint: 100,
  multiplierBps: 10_000,
  maxPointsPerEvent: null,
  silverThreshold: 1_000,
  goldThreshold: 5_000,
  vipThreshold: 15_000,
};

function noStore(res: Response) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
}

function stripProductionBearer(req: Request) {
  if (process.env.NODE_ENV === "production" && process.env.HRB_ALLOW_BEARER_AUTH !== "true") {
    delete req.headers.authorization;
  }
}

async function authenticatedScope(req: Request, res: Response) {
  stripProductionBearer(req);
  const ctx = await createContext({ req, res });
  if (!ctx.user) return null;
  return { user: ctx.user, tenantId: resolveTenantId(ctx.user) };
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return db;
}

function mayOperateLoyalty(role: string | null | undefined) {
  return role === "admin" || role === "operations_manager";
}

function programFromRow(row: Record<string, unknown> | undefined): Program {
  if (!row) return DEFAULT_PROGRAM;
  return {
    status: row.status === "ACTIVE" ? "ACTIVE" : "PAUSED",
    minorUnitsPerPoint: Number(row.minorUnitsPerPoint),
    multiplierBps: Number(row.multiplierBps),
    maxPointsPerEvent: row.maxPointsPerEvent == null ? null : Number(row.maxPointsPerEvent),
    silverThreshold: Number(row.silverThreshold),
    goldThreshold: Number(row.goldThreshold),
    vipThreshold: Number(row.vipThreshold),
  };
}

function tierFor(lifetimeEarned: number, program: Program): VipTier {
  if (lifetimeEarned >= program.vipThreshold) return "VIP";
  if (lifetimeEarned >= program.goldThreshold) return "GOLD";
  if (lifetimeEarned >= program.silverThreshold) return "SILVER";
  return "STANDARD";
}

function idempotencyKey(tenantId: string, event: "EARN" | "REDEEM", sourceRef: string) {
  return createHash("sha256").update(`${tenantId}|${event}|${sourceRef}`, "utf8").digest("hex");
}

function programQuery(tenantId: string) {
  return sql`
    SELECT status,
           minor_units_per_point AS "minorUnitsPerPoint",
           multiplier_bps AS "multiplierBps",
           max_points_per_event AS "maxPointsPerEvent",
           silver_threshold AS "silverThreshold",
           gold_threshold AS "goldThreshold",
           vip_threshold AS "vipThreshold"
    FROM loyalty_programs
    WHERE tenant_id = ${tenantId}
    LIMIT 1
  `;
}

export function registerLoyaltyRoutes(app: Express) {
  app.get("/api/loyalty/program", async (req, res) => {
    try {
      noStore(res);
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      const db = await requireDb();
      const result = await db.execute(programQuery(scope.tenantId));
      return res.status(200).json({ ok: true, program: programFromRow(result.rows[0] as Record<string, unknown> | undefined), configured: Boolean(result.rows[0]) });
    } catch {
      return res.status(503).json({ ok: false, error: "LOYALTY_PROGRAM_UNAVAILABLE" });
    }
  });

  app.put("/api/loyalty/program", async (req, res) => {
    try {
      noStore(res);
      if (req.header("x-hrb-loyalty")?.trim().toLowerCase() !== "configure") {
        return res.status(400).json({ ok: false, error: "HRB_LOYALTY_HEADER_REQUIRED" });
      }
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      if (scope.user.role !== "admin") return res.status(403).json({ ok: false, error: "LOYALTY_ADMIN_REQUIRED" });
      const input = programSchema.safeParse(req.body);
      if (!input.success) return res.status(400).json({ ok: false, error: "INVALID_LOYALTY_PROGRAM" });
      const db = await requireDb();
      await db.execute(sql`
        INSERT INTO loyalty_programs
          (tenant_id, status, minor_units_per_point, multiplier_bps, max_points_per_event,
           silver_threshold, gold_threshold, vip_threshold, updated_by)
        VALUES
          (${scope.tenantId}, ${input.data.status}, ${input.data.minorUnitsPerPoint}, ${input.data.multiplierBps},
           ${input.data.maxPointsPerEvent}, ${input.data.silverThreshold}, ${input.data.goldThreshold},
           ${input.data.vipThreshold}, ${Number(scope.user.id)})
        ON CONFLICT (tenant_id) DO UPDATE SET
          status = EXCLUDED.status,
          minor_units_per_point = EXCLUDED.minor_units_per_point,
          multiplier_bps = EXCLUDED.multiplier_bps,
          max_points_per_event = EXCLUDED.max_points_per_event,
          silver_threshold = EXCLUDED.silver_threshold,
          gold_threshold = EXCLUDED.gold_threshold,
          vip_threshold = EXCLUDED.vip_threshold,
          updated_by = EXCLUDED.updated_by,
          updated_at = now()
      `);
      await recordAuditEvent({
        action: "loyalty_program_configured",
        entityType: "loyalty_program",
        entityId: scope.tenantId,
        userId: scope.user.id,
        tenantId: scope.tenantId,
        metadata: { status: input.data.status, rateConfigured: true, tierThresholdsConfigured: true },
      });
      return res.status(200).json({ ok: true, program: input.data });
    } catch {
      return res.status(503).json({ ok: false, error: "LOYALTY_PROGRAM_UPDATE_UNAVAILABLE" });
    }
  });

  app.get("/api/loyalty/accounts/:subjectType/:subjectRef", async (req, res) => {
    try {
      noStore(res);
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      const subjectType = subjectTypeSchema.safeParse(String(req.params.subjectType).toUpperCase());
      const subjectRef = subjectRefSchema.safeParse(req.params.subjectRef);
      if (!subjectType.success || !subjectRef.success) return res.status(400).json({ ok: false, error: "INVALID_LOYALTY_SUBJECT" });
      const db = await requireDb();
      const result = await db.execute(sql`
        SELECT account_id AS "accountId", subject_type AS "subjectType", subject_ref AS "subjectRef",
               status, available_points AS "availablePoints", lifetime_earned AS "lifetimeEarned",
               tier, updated_at AS "updatedAt"
        FROM loyalty_accounts
        WHERE tenant_id = ${scope.tenantId}
          AND subject_type = ${subjectType.data}
          AND subject_ref = ${subjectRef.data}
        LIMIT 1
      `);
      const account = result.rows[0];
      if (!account) return res.status(404).json({ ok: false, error: "LOYALTY_ACCOUNT_NOT_FOUND" });
      return res.status(200).json({ ok: true, account });
    } catch {
      return res.status(503).json({ ok: false, error: "LOYALTY_ACCOUNT_UNAVAILABLE" });
    }
  });

  app.post("/api/loyalty/earn", async (req, res) => {
    try {
      noStore(res);
      if (req.header("x-hrb-loyalty")?.trim().toLowerCase() !== "earn") {
        return res.status(400).json({ ok: false, error: "HRB_LOYALTY_HEADER_REQUIRED" });
      }
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      if (!mayOperateLoyalty(scope.user.role)) return res.status(403).json({ ok: false, error: "LOYALTY_OPERATOR_REQUIRED" });
      const input = earnSchema.safeParse(req.body);
      if (!input.success) return res.status(400).json({ ok: false, error: "INVALID_LOYALTY_EARN" });
      const db = await requireDb();
      const idem = idempotencyKey(scope.tenantId, "EARN", input.data.sourceRef);

      const outcome = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${scope.tenantId}|${idem}`}))`);
        const existing = await tx.execute(sql`
          SELECT l.ledger_id AS "ledgerId", l.delta_points AS "deltaPoints", l.balance_after AS "balanceAfter",
                 a.account_id AS "accountId", a.lifetime_earned AS "lifetimeEarned", a.tier
          FROM loyalty_ledger l
          INNER JOIN loyalty_accounts a ON a.account_id = l.account_id AND a.tenant_id = l.tenant_id
          WHERE l.tenant_id = ${scope.tenantId} AND l.idempotency_key = ${idem}
          LIMIT 1
        `);
        if (existing.rows[0]) return { reused: true, ...(existing.rows[0] as Record<string, unknown>) };

        const programResult = await tx.execute(programQuery(scope.tenantId));
        const program = programFromRow(programResult.rows[0] as Record<string, unknown> | undefined);
        if (program.status !== "ACTIVE") throw new Error("LOYALTY_PROGRAM_PAUSED");

        const proposedAccountId = randomUUID();
        await tx.execute(sql`
          INSERT INTO loyalty_accounts
            (account_id, tenant_id, subject_type, subject_ref, created_by)
          VALUES
            (${proposedAccountId}::uuid, ${scope.tenantId}, ${input.data.subjectType}, ${input.data.subjectRef}, ${Number(scope.user.id)})
          ON CONFLICT (tenant_id, subject_type, subject_ref) DO NOTHING
        `);
        const accountResult = await tx.execute(sql`
          SELECT account_id AS "accountId", status, available_points AS "availablePoints",
                 lifetime_earned AS "lifetimeEarned", tier
          FROM loyalty_accounts
          WHERE tenant_id = ${scope.tenantId}
            AND subject_type = ${input.data.subjectType}
            AND subject_ref = ${input.data.subjectRef}
          FOR UPDATE
        `);
        const account = accountResult.rows[0] as { accountId?: string; status?: string; availablePoints?: unknown; lifetimeEarned?: unknown; tier?: string } | undefined;
        if (!account?.accountId || account.status !== "ACTIVE") throw new Error("LOYALTY_ACCOUNT_NOT_ACTIVE");

        const points = calculateEarnedPoints({
          eligibleAmountMinor: input.data.eligibleAmountMinor,
          minorUnitsPerPoint: program.minorUnitsPerPoint,
          multiplierBps: program.multiplierBps,
          maxPoints: program.maxPointsPerEvent ?? undefined,
        });
        if (points === 0) {
          return {
            reused: false,
            noLedger: true,
            accountId: account.accountId,
            deltaPoints: 0,
            balanceAfter: Number(account.availablePoints ?? 0),
            lifetimeEarned: Number(account.lifetimeEarned ?? 0),
            tier: account.tier ?? "STANDARD",
          };
        }

        const balanceAfter = Number(account.availablePoints ?? 0) + points;
        const lifetimeEarned = Number(account.lifetimeEarned ?? 0) + points;
        const tier = tierFor(lifetimeEarned, program);
        await tx.execute(sql`
          UPDATE loyalty_accounts
          SET available_points = ${balanceAfter}, lifetime_earned = ${lifetimeEarned}, tier = ${tier}, updated_at = now()
          WHERE account_id = ${account.accountId}::uuid AND tenant_id = ${scope.tenantId}
        `);
        const ledgerId = randomUUID();
        await tx.execute(sql`
          INSERT INTO loyalty_ledger
            (ledger_id, tenant_id, account_id, event_type, delta_points, balance_after,
             source_ref, idempotency_key, occurred_by)
          VALUES
            (${ledgerId}::uuid, ${scope.tenantId}, ${account.accountId}::uuid, 'EARN', ${points}, ${balanceAfter},
             ${input.data.sourceRef}, ${idem}, ${Number(scope.user.id)})
        `);
        return { reused: false, ledgerId, accountId: account.accountId, deltaPoints: points, balanceAfter, lifetimeEarned, tier };
      });

      await recordAuditEvent({
        action: outcome.reused ? "loyalty_earn_replayed" : "loyalty_points_earned",
        entityType: "loyalty_account",
        entityId: String(outcome.accountId ?? "unknown"),
        userId: scope.user.id,
        tenantId: scope.tenantId,
        metadata: { deltaPoints: Number(outcome.deltaPoints ?? 0), idempotentReplay: Boolean(outcome.reused), noLedger: Boolean(outcome.noLedger) },
      });
      return res.status(200).json({ ok: true, result: outcome });
    } catch (error) {
      const code = error instanceof Error ? error.message : "LOYALTY_EARN_UNAVAILABLE";
      if (code === "LOYALTY_PROGRAM_PAUSED") return res.status(409).json({ ok: false, error: code });
      if (code === "LOYALTY_ACCOUNT_NOT_ACTIVE") return res.status(409).json({ ok: false, error: code });
      return res.status(503).json({ ok: false, error: "LOYALTY_EARN_UNAVAILABLE" });
    }
  });

  app.post("/api/loyalty/redeem", async (req, res) => {
    try {
      noStore(res);
      if (req.header("x-hrb-loyalty")?.trim().toLowerCase() !== "redeem") {
        return res.status(400).json({ ok: false, error: "HRB_LOYALTY_HEADER_REQUIRED" });
      }
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      if (!mayOperateLoyalty(scope.user.role)) return res.status(403).json({ ok: false, error: "LOYALTY_OPERATOR_REQUIRED" });
      const input = redeemSchema.safeParse(req.body);
      if (!input.success) return res.status(400).json({ ok: false, error: "INVALID_LOYALTY_REDEEM" });
      const db = await requireDb();
      const idem = idempotencyKey(scope.tenantId, "REDEEM", input.data.sourceRef);

      const outcome = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${scope.tenantId}|${idem}`}))`);
        const existing = await tx.execute(sql`
          SELECT l.ledger_id AS "ledgerId", l.delta_points AS "deltaPoints", l.balance_after AS "balanceAfter",
                 a.account_id AS "accountId", a.lifetime_earned AS "lifetimeEarned", a.tier
          FROM loyalty_ledger l
          INNER JOIN loyalty_accounts a ON a.account_id = l.account_id AND a.tenant_id = l.tenant_id
          WHERE l.tenant_id = ${scope.tenantId} AND l.idempotency_key = ${idem}
          LIMIT 1
        `);
        if (existing.rows[0]) return { reused: true, ...(existing.rows[0] as Record<string, unknown>) };

        const accountResult = await tx.execute(sql`
          SELECT account_id AS "accountId", status, available_points AS "availablePoints",
                 lifetime_earned AS "lifetimeEarned", tier
          FROM loyalty_accounts
          WHERE tenant_id = ${scope.tenantId}
            AND subject_type = ${input.data.subjectType}
            AND subject_ref = ${input.data.subjectRef}
          FOR UPDATE
        `);
        const account = accountResult.rows[0] as { accountId?: string; status?: string; availablePoints?: unknown; lifetimeEarned?: unknown; tier?: string } | undefined;
        if (!account?.accountId || account.status !== "ACTIVE") throw new Error("LOYALTY_ACCOUNT_NOT_ACTIVE");
        const currentBalance = Number(account.availablePoints ?? 0);
        if (currentBalance < input.data.points) throw new Error("LOYALTY_INSUFFICIENT_POINTS");
        const balanceAfter = currentBalance - input.data.points;
        await tx.execute(sql`
          UPDATE loyalty_accounts
          SET available_points = ${balanceAfter}, updated_at = now()
          WHERE account_id = ${account.accountId}::uuid AND tenant_id = ${scope.tenantId}
        `);
        const ledgerId = randomUUID();
        await tx.execute(sql`
          INSERT INTO loyalty_ledger
            (ledger_id, tenant_id, account_id, event_type, delta_points, balance_after,
             source_ref, idempotency_key, occurred_by)
          VALUES
            (${ledgerId}::uuid, ${scope.tenantId}, ${account.accountId}::uuid, 'REDEEM', ${-input.data.points}, ${balanceAfter},
             ${input.data.sourceRef}, ${idem}, ${Number(scope.user.id)})
        `);
        return {
          reused: false,
          ledgerId,
          accountId: account.accountId,
          deltaPoints: -input.data.points,
          balanceAfter,
          lifetimeEarned: Number(account.lifetimeEarned ?? 0),
          tier: account.tier ?? "STANDARD",
        };
      });

      await recordAuditEvent({
        action: outcome.reused ? "loyalty_redeem_replayed" : "loyalty_points_redeemed",
        entityType: "loyalty_account",
        entityId: String(outcome.accountId ?? "unknown"),
        userId: scope.user.id,
        tenantId: scope.tenantId,
        metadata: { deltaPoints: Number(outcome.deltaPoints ?? 0), idempotentReplay: Boolean(outcome.reused) },
      });
      return res.status(200).json({ ok: true, result: outcome });
    } catch (error) {
      const code = error instanceof Error ? error.message : "LOYALTY_REDEEM_UNAVAILABLE";
      if (["LOYALTY_ACCOUNT_NOT_ACTIVE", "LOYALTY_INSUFFICIENT_POINTS"].includes(code)) {
        return res.status(409).json({ ok: false, error: code });
      }
      return res.status(503).json({ ok: false, error: "LOYALTY_REDEEM_UNAVAILABLE" });
    }
  });
}
