import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAuditEvent } from "../auth/auditRecorder";
import { retailClosureRouter } from "./retailClosure";

const roleKeys = [
  "OWNER", "BRANCH_OPERATOR", "CASHIER_BUYER", "SHIFT_REVIEWER",
  "CENTRAL_ACCOUNTANT", "DATA_REVIEWER", "STOCK_AUDITOR",
] as const;
const actionKeys = [
  "BRANCH_OPERATIONS_READ", "REQUEST_PURCHASE", "RECEIVE_PURCHASE",
  "DECLARE_SHIFT_CLOSE", "REVIEW_SHIFT_CLOSE", "REVIEW_STOCK", "MATCH_INVOICE", "REQUEST_PAYMENT",
  "REVIEW_DATA_EXCEPTION",
] as const;
const authorizationTypes = [
  "PURCHASE_REQUEST", "PAYMENT_RELEASE", "SUPPLIER_BANK_CHANGE", "CONNECTOR_PROFILE",
] as const;

type RoleKey = (typeof roleKeys)[number];
type ActionKey = (typeof actionKeys)[number];
type AuthorizationType = (typeof authorizationTypes)[number];
type ScopeRow = {
  scope_id: string;
  role_key: RoleKey;
  branch_id: number | null;
  warehouse_id: number | null;
  cash_drawer_ref: string | null;
  permitted_actions: unknown;
  request_limit: string | null;
};

const actionsByRole: Record<RoleKey, readonly ActionKey[]> = {
  OWNER: [],
  BRANCH_OPERATOR: ["BRANCH_OPERATIONS_READ"],
  CASHIER_BUYER: ["BRANCH_OPERATIONS_READ", "REQUEST_PURCHASE", "RECEIVE_PURCHASE", "DECLARE_SHIFT_CLOSE"],
  SHIFT_REVIEWER: ["BRANCH_OPERATIONS_READ", "REVIEW_SHIFT_CLOSE"],
  CENTRAL_ACCOUNTANT: ["MATCH_INVOICE", "REQUEST_PAYMENT"],
  DATA_REVIEWER: ["REVIEW_DATA_EXCEPTION"],
  STOCK_AUDITOR: ["BRANCH_OPERATIONS_READ", "REVIEW_STOCK"],
};

// These are only navigation/module grants.  All sensitive records continue to
// require the branch/drawer/warehouse scoped action check below.
const modulesByRole: Record<Exclude<RoleKey, "OWNER">, readonly string[]> = {
  BRANCH_OPERATOR: ["dashboard", "retail"],
  CASHIER_BUYER: ["dashboard", "retail"],
  SHIFT_REVIEWER: ["dashboard", "retail"],
  CENTRAL_ACCOUNTANT: ["dashboard", "retail", "accounting"],
  DATA_REVIEWER: ["dashboard", "retail"],
  STOCK_AUDITOR: ["dashboard", "retail"],
};

function membershipRole(roleKey: Exclude<RoleKey, "OWNER">): string {
  return roleKey.toLowerCase();
}

function asActions(value: unknown): ActionKey[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is ActionKey => actionKeys.includes(entry as ActionKey));
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

/** Owner is derived only from the active server-side membership, never an input. */
function requireTenantOwner(ctx: { user: { id: number; role?: string; tenantRole?: string | null } | null | undefined }) {
  const membershipRole = ctx.user?.tenantRole?.trim().toLowerCase();
  if (!ctx.user || ctx.user.role !== "admin" || !["owner", "business_owner"].includes(membershipRole || "")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "OWNER_OPERATION_REQUIRED" });
  }
  return ctx.user;
}

function scopeMatches(scope: ScopeRow, target: { branchId?: number; warehouseId?: number; cashDrawerRef?: string }) {
  return (scope.branch_id === null || target.branchId === undefined || scope.branch_id === target.branchId)
    && (scope.warehouse_id === null || target.warehouseId === undefined || scope.warehouse_id === target.warehouseId)
    && (scope.cash_drawer_ref === null || target.cashDrawerRef === undefined || scope.cash_drawer_ref === target.cashDrawerRef);
}

async function requireOperationalScope(
  ctx: { tenantId: string; user: { openId: string; id: number } },
  action: ActionKey,
  target: { branchId?: number; warehouseId?: number; cashDrawerRef?: string; requestedAmount?: number },
  roles?: readonly RoleKey[],
): Promise<ScopeRow> {
  const db = await dbOrThrow();
  const result = await db.execute(sql`
    SELECT scope_id,role_key,branch_id,warehouse_id,cash_drawer_ref,permitted_actions,request_limit
    FROM retail_user_access_scopes
    WHERE tenant_id=${ctx.tenantId}
      AND user_open_id=${ctx.user.openId}
      AND status='ACTIVE'
      AND active_from <= now()
      AND (expires_at IS NULL OR expires_at > now())
  `);
  const matching = (result.rows as ScopeRow[]).find(scope =>
    (!roles || roles.includes(scope.role_key))
    && asActions(scope.permitted_actions).includes(action)
    && scopeMatches(scope, target)
    && (target.requestedAmount === undefined || scope.request_limit === null || target.requestedAmount <= Number(scope.request_limit)),
  );
  if (!matching) throw new TRPCError({ code: "FORBIDDEN", message: "RETAIL_OPERATION_SCOPE_FORBIDDEN" });
  return matching;
}

async function audit(ctx: { tenantId: string; user: { id: number } }, action: string, entityType: string, entityId: string, metadata: Record<string, unknown>) {
  await recordAuditEvent({
    userId: ctx.user.id,
    tenantId: ctx.tenantId,
    action,
    entityType,
    entityId,
    metadata,
    auditStatus: "success",
  });
}

const scopeInput = z.object({
  userOpenId: z.string().trim().min(3).max(256),
  roleKey: z.enum(roleKeys).exclude(["OWNER"]),
  branchId: z.number().int().positive().optional(),
  warehouseId: z.number().int().positive().optional(),
  cashDrawerRef: z.string().trim().min(2).max(96).optional(),
  permittedActions: z.array(z.enum(actionKeys)).min(1).max(actionKeys.length),
  requestLimit: z.number().nonnegative().max(10_000_000).optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export const retailOperationalControlsRouter = router({
  closure: retailClosureRouter,

  /** Owner-only, user-specific grant. It cannot grant ownership or an action outside the role allow-list. */
  grantScope: admittedTenantProcedure
    .input(scopeInput)
    .mutation(async ({ ctx, input }) => {
      const owner = requireTenantOwner(ctx); const db = await dbOrThrow();
      const allowed = actionsByRole[input.roleKey];
      const actions = Array.from(new Set(input.permittedActions));
      if (actions.some(action => !allowed.includes(action))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "ROLE_ACTION_COMBINATION_FORBIDDEN" });
      }
      if (["CASHIER_BUYER", "BRANCH_OPERATOR", "SHIFT_REVIEWER", "STOCK_AUDITOR"].includes(input.roleKey) && !input.branchId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "BRANCH_SCOPE_REQUIRED" });
      }
      if (input.roleKey === "CASHIER_BUYER" && !input.cashDrawerRef) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "CASH_DRAWER_SCOPE_REQUIRED" });
      }
      const membership = await db.execute(sql`
        SELECT id FROM tenant_memberships
        WHERE tenant_id=${ctx.tenantId} AND user_open_id=${input.userOpenId} AND status='active'
        FOR UPDATE
      `);
      if (!(membership.rows[0] as { id?: number } | undefined)?.id) {
        throw new TRPCError({ code: "NOT_FOUND", message: "ACTIVE_TENANT_MEMBER_NOT_FOUND" });
      }
      const effectiveRole = membershipRole(input.roleKey);
      const navigationModules = modulesByRole[input.roleKey];
      await db.execute(sql`
        INSERT INTO role_permissions (tenant_id,role_name,permissions,description)
        VALUES (${ctx.tenantId},${effectiveRole},${JSON.stringify(navigationModules)}::jsonb,${`Retail role ${effectiveRole}; sensitive access needs an operational scope.`})
        ON CONFLICT (tenant_id,role_name) DO UPDATE SET permissions=EXCLUDED.permissions,description=EXCLUDED.description,updated_at=now()
      `);
      await db.execute(sql`
        UPDATE tenant_memberships SET tenant_role=${effectiveRole},updated_at=now()
        WHERE tenant_id=${ctx.tenantId} AND user_open_id=${input.userOpenId} AND status='active'
      `);
      const scopeId = randomUUID();
      const expiry = input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString() : null;
      await db.execute(sql`
        INSERT INTO retail_user_access_scopes
          (scope_id,tenant_id,user_open_id,role_key,branch_id,warehouse_id,cash_drawer_ref,permitted_actions,request_limit,expires_at,granted_by)
        VALUES
          (${scopeId},${ctx.tenantId},${input.userOpenId},${input.roleKey},${input.branchId ?? null},${input.warehouseId ?? null},${input.cashDrawerRef ?? null},${JSON.stringify(actions)}::jsonb,${input.requestLimit ?? null},${expiry}::timestamptz,${owner.id})
      `);
      await audit(ctx, "retail_scope_granted", "retail_access_scope", scopeId, {
        roleKey: input.roleKey, branchId: input.branchId ?? null, warehouseId: input.warehouseId ?? null,
        cashDrawerRef: input.cashDrawerRef ?? null, actionCount: actions.length, expiresInDays: input.expiresInDays ?? null,
      });
      return { scopeId, roleKey: input.roleKey, expiresAt: expiry, state: "ACTIVE" as const };
    }),

  revokeScope: admittedTenantProcedure
    .input(z.object({ scopeId: z.string().uuid(), reason: z.string().trim().min(3).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const owner = requireTenantOwner(ctx); const db = await dbOrThrow();
      const changed = await db.execute(sql`
        UPDATE retail_user_access_scopes
        SET status='REVOKED',revoked_by=${owner.id},revoked_at=now(),updated_at=now()
        WHERE tenant_id=${ctx.tenantId} AND scope_id=${input.scopeId} AND status='ACTIVE'
        RETURNING scope_id
      `);
      if (!(changed.rows[0] as { scope_id?: string } | undefined)?.scope_id) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RETAIL_SCOPE_NOT_ACTIVE" });
      }
      await audit(ctx, "retail_scope_revoked", "retail_access_scope", input.scopeId, { reason: input.reason });
      return { scopeId: input.scopeId, state: "REVOKED" as const };
    }),

  listOwnerScopes: admittedTenantProcedure.query(async ({ ctx }) => {
    requireTenantOwner(ctx); const db = await dbOrThrow();
    // Owner view has no credentials, camera data, cash balances, or unrelated employee data.
    return (await db.execute(sql`
      SELECT scope_id,user_open_id,role_key,branch_id,warehouse_id,cash_drawer_ref,permitted_actions,request_limit,status,active_from,expires_at,revoked_at,created_at
      FROM retail_user_access_scopes WHERE tenant_id=${ctx.tenantId}
      ORDER BY created_at DESC
    `)).rows;
  }),

  listTenantMembers: admittedTenantProcedure.query(async ({ ctx }) => {
    requireTenantOwner(ctx); const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT tm.user_open_id,u.name,tm.tenant_role,tm.status
      FROM tenant_memberships tm
      LEFT JOIN users u ON u.openid=tm.user_open_id
      WHERE tm.tenant_id=${ctx.tenantId} AND tm.status='active'
      ORDER BY COALESCE(u.name,tm.user_open_id) ASC
    `)).rows;
  }),

  myWorkspace: admittedTenantProcedure.query(async ({ ctx }) => {
    const membershipRole = ctx.user.tenantRole?.trim().toLowerCase();
    // A business owner receives only an owner decision shell. It is not an
    // employee scope and contains no staff, cash, or integration credentials.
    if (ctx.user.role === "admin" && ["owner", "business_owner"].includes(membershipRole || "")) {
      return [{ scope_id: "OWNER_DECISION_SHELL", role_key: "OWNER", branch_id: null, warehouse_id: null, cash_drawer_ref: null, permitted_actions: [], request_limit: null, status: "ACTIVE", active_from: null, expires_at: null }];
    }
    const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT scope_id,role_key,branch_id,warehouse_id,cash_drawer_ref,permitted_actions,request_limit,status,active_from,expires_at
      FROM retail_user_access_scopes
      WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId} AND status='ACTIVE'
        AND active_from <= now() AND (expires_at IS NULL OR expires_at > now())
      ORDER BY created_at DESC
    `)).rows;
  }),

  requestOwnerAuthorization: admittedTenantProcedure
    .input(z.object({
      authorizationType: z.enum(authorizationTypes),
      subjectRef: z.string().trim().min(3).max(128),
      reason: z.string().trim().min(3).max(1000),
      requestedAmount: z.number().nonnegative().max(10_000_000).optional(),
      branchId: z.number().int().positive().optional(),
      warehouseId: z.number().int().positive().optional(),
      cashDrawerRef: z.string().trim().min(2).max(96).optional(),
      expiresInMinutes: z.number().int().min(5).max(1_440).default(60),
    }))
    .mutation(async ({ ctx, input }) => {
      const requiredAction: Record<AuthorizationType, ActionKey> = {
        PURCHASE_REQUEST: "REQUEST_PURCHASE",
        PAYMENT_RELEASE: "REQUEST_PAYMENT",
        SUPPLIER_BANK_CHANGE: "MATCH_INVOICE",
        CONNECTOR_PROFILE: "BRANCH_OPERATIONS_READ",
      };
      await requireOperationalScope(ctx, requiredAction[input.authorizationType], input);
      const db = await dbOrThrow(); const authorizationId = randomUUID();
      const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60_000).toISOString();
      try {
        await db.execute(sql`
          INSERT INTO retail_owner_authorizations
            (authorization_id,tenant_id,authorization_type,subject_ref,requested_by,requested_amount,requested_scope,reason,expires_at)
          VALUES
            (${authorizationId},${ctx.tenantId},${input.authorizationType},${input.subjectRef},${ctx.user.id},${input.requestedAmount ?? null},${JSON.stringify({ branchId: input.branchId ?? null, warehouseId: input.warehouseId ?? null, cashDrawerRef: input.cashDrawerRef ?? null })}::jsonb,${input.reason},${expiresAt}::timestamptz)
        `);
      } catch {
        throw new TRPCError({ code: "CONFLICT", message: "OWNER_AUTHORIZATION_ALREADY_EXISTS_FOR_SUBJECT" });
      }
      await audit(ctx, "retail_owner_authorization_requested", "retail_owner_authorization", authorizationId, {
        authorizationType: input.authorizationType, subjectRef: input.subjectRef, branchId: input.branchId ?? null,
        requestedAmount: input.requestedAmount ?? null, expiresInMinutes: input.expiresInMinutes,
      });
      return { authorizationId, state: "PENDING" as const, expiresAt };
    }),

  listMyAuthorizations: admittedTenantProcedure.query(async ({ ctx }) => {
    const db = await dbOrThrow();
    // Do not expose the approver identity or decision note to the requester.
    return (await db.execute(sql`
      SELECT authorization_id,authorization_type,subject_ref,state,requested_amount,amount_limit,requested_at,decided_at,expires_at
      FROM retail_owner_authorizations
      WHERE tenant_id=${ctx.tenantId} AND requested_by=${ctx.user.id}
      ORDER BY requested_at DESC
    `)).rows;
  }),

  listOwnerAuthorizationQueue: admittedTenantProcedure.query(async ({ ctx }) => {
    requireTenantOwner(ctx); const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT authorization_id,authorization_type,subject_ref,requested_by,state,requested_amount,requested_scope,reason,requested_at,expires_at
      FROM retail_owner_authorizations
      WHERE tenant_id=${ctx.tenantId} AND state='PENDING'
      ORDER BY requested_at ASC
    `)).rows;
  }),

  decideAuthorization: admittedTenantProcedure
    .input(z.object({ authorizationId: z.string().uuid(), decision: z.enum(["APPROVED", "REJECTED"]), amountLimit: z.number().nonnegative().max(10_000_000).optional(), note: z.string().trim().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const owner = requireTenantOwner(ctx); const db = await dbOrThrow();
      if (input.decision === "APPROVED" && input.amountLimit === undefined) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "APPROVAL_LIMIT_REQUIRED" });
      }
      const row = await db.transaction(async (tx: any) => {
        const changed = await tx.execute(sql`
          UPDATE retail_owner_authorizations
          SET state=${input.decision},approver_id=${owner.id},amount_limit=${input.amountLimit ?? null},decision_note=${input.note ?? null},decided_at=now(),updated_at=now()
          WHERE tenant_id=${ctx.tenantId} AND authorization_id=${input.authorizationId} AND state='PENDING' AND expires_at > now()
          RETURNING authorization_id,authorization_type,subject_ref
        `);
        const approval = changed.rows[0] as { authorization_id?: string; authorization_type?: string; subject_ref?: string } | undefined;
        if (!approval?.authorization_id) return undefined;
        if (approval.authorization_type === "PURCHASE_REQUEST") {
          await tx.execute(sql`
            UPDATE retail_purchase_requests SET status=${input.decision === "APPROVED" ? "APPROVED" : "REJECTED"},updated_at=now()
            WHERE tenant_id=${ctx.tenantId} AND request_id=${approval.subject_ref}::uuid AND owner_authorization_id=${input.authorizationId} AND status='PENDING_OWNER'
          `);
        }
        if (approval.authorization_type === "PAYMENT_RELEASE") {
          await tx.execute(sql`
            UPDATE retail_payment_requests SET status=${input.decision === "APPROVED" ? "APPROVED_FOR_EXTERNAL_EXECUTION" : "REJECTED"},updated_at=now()
            WHERE tenant_id=${ctx.tenantId} AND payment_request_id=${approval.subject_ref}::uuid AND owner_authorization_id=${input.authorizationId} AND status='PENDING_OWNER'
          `);
        }
        return approval;
      });
      if (!row?.authorization_id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "OWNER_AUTHORIZATION_NOT_PENDING_OR_EXPIRED" });
      await audit(ctx, `retail_owner_authorization_${input.decision.toLowerCase()}`, "retail_owner_authorization", input.authorizationId, {
        authorizationType: row.authorization_type, subjectRef: row.subject_ref, amountLimit: input.amountLimit ?? null,
      });
      // A receipt is visible to the requesting role; it intentionally carries no owner identity.
      return { authorizationId: input.authorizationId, state: input.decision, amountLimit: input.amountLimit ?? null, approverIdentityExposed: false as const };
    }),
});
