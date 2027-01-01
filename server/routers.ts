import { siteLiveRouter } from "./routers/siteLive";
import { platformContentRouter } from "./routers/platformContent";
import { whatsappInboxRouter } from "./routers/whatsappInbox";
import { evidenceOperationsRouter } from "./routers/evidenceOperations";
import { ownerMaintenanceRouter } from "./routers/ownerMaintenance";
import { operationalAssetsRouter } from "./routers/operationalAssets";
import { customerRecognitionRouter } from "./routers/customerRecognition";
import { serviceDevelopmentRouter } from "./routers/serviceDevelopment";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import {
  admittedEnterpriseProcedure,
  publicProcedure,
  protectedProcedure,
  router,
} from "./_core/trpc";
import {
  getDashboardStats,
  getShipments,
  getShipmentById,
  getVehicles,
  getCustomers,
  getCustomerById,
  getTrips,
} from "./db";
import { getDb } from "./db";
import { TRPCError } from "@trpc/server";
import {
  deadLetterQueue,
  ilmEvents,
  sensitiveDataAudit,
  systemContracts,
  drivers,
} from "../drizzle/schema";
import { eq, desc, and, sql } from "drizzle-orm";
import { aiOrchestratorRouter } from "./routers/aiOrchestrator";
import { accountingRouter } from "./routers/accounting";
import { accountingBaselineRouter } from "./routers/accountingBaseline";
import { inventoryRouter } from "./routers/inventory";
import { manufacturingRouter } from "./routers/manufacturing";
import { hrRouter } from "./routers/hr";
import { projectsRouter } from "./routers/projects";
import { documentsRouter } from "./routers/documents";
import { monitoringRouter } from "./routers/monitoring";
import { agricultureRouter } from "./routers/agriculture";
import { appModulesRouter } from "./routers/appModules";
import { integrationsRouter } from "./routers/integrations";
import { aiProvidersRouter } from "./routers/aiProviders";
import { msOAuthRouter } from "./routers/msOAuth";
import { platformObserverRouter } from "./routers/platformObserver";
import { platformMonitorRouter } from "./routers/platformMonitor";
import { voiceRouter } from "./routers/voice";
import {
  sourceStoreRouter,
  refreshPipelineRouter,
} from "./routers/sourceStore";
import { sourceAgentRouter } from "./routers/sourceAgent";
import { agentGovernanceRouter } from "./routers/agentGovernance";
import { logisticsAccountingRouter } from "./routers/logisticsAccounting";
import { storagePresignRouter } from "./routers/storagePresign";
import { chatRouter } from "./routers/chat";
import { apiKeysRouter } from "./routers/apiKeys";
import { chartOfAccountsRouter } from "./routers/chartOfAccounts";
import { ownerAdmissionRouter } from "./routers/ownerAdmission";
import { ownerRenterRouter } from "./routers/ownerRenter";
import { ingestionCoreRouter } from "./routers/ingestionCore";
import { ownerExecutionBridgeRouter } from "./routers/ownerExecutionBridge";
import { subscriptionControlRouter } from "./routers/subscriptionControl";
import { subscriptionsVaultRouter } from "./routers/subscriptionsVault";
import { ownerSmartReadRouter } from "./routers/ownerSmartRead";
import { decisionPulseRouter } from "./routers/decisionPulse";
import { supportBridgeRouter } from "./routers/supportBridge";
import { businessOnboardingRouter } from "./routers/businessOnboarding";
import { sectorTemplateSetupRouter } from "./routers/sectorTemplateSetup";
import { flexibleOnboardingRouter } from "./routers/flexibleOnboarding";
import { operationalEventsRouter } from "./routers/operationalEvents";
import { retailOperationalControlsRouter } from "./routers/retailOperationalControls";
import { retailPurchaseWorkflowRouter } from "./routers/retailPurchaseWorkflow";
import { retailConnectorContractsRouter } from "./routers/retailConnectorContracts";
import { smartCaptureRouter } from "./routers/smartCapture";
import { smartCaptureSpatialRouter } from "./routers/smartCaptureSpatial";
import { tenantAdvisorRouter } from "./routers/tenantAdvisor";
import { nativeMobileRouter } from "./routers/nativeMobile";
// ─────────────────────────────────────────────────────────────────────────────
// Hardened business routers.
//
// These nine namespaces were previously defined inline in this file, and fourteen
// of their procedures were publicProcedure — no authentication at all — over
// queries carrying no tenant predicate. drivers.list returned every driver of
// every organisation, national identity numbers included, to any caller.
//
// Each file below already enforced what the inline version did not: an enterprise
// procedure gated on an enabled module and a domain permission, the tenant read
// from the verified session, and an explicit predicate on every query. They were
// written, committed, and never registered — so the weaker inline definitions were
// what actually served traffic.
//
// Registering them is a recovery, not a rewrite.
// ─────────────────────────────────────────────────────────────────────────────
import { dashboardRouter } from "./routers/dashboard";
import { shipmentsRouter } from "./routers/shipments";
import { vehiclesRouter } from "./routers/vehicles";
import { driversRouter } from "./routers/drivers";
import { customersRouter } from "./routers/customers";
import { tripsRouter } from "./routers/trips";
import { insuranceClaimsRouter } from "./routers/insuranceClaims";
// ─────────────────────────────────────────────────────────────────────────────
// Recovered after a verification error of my own.
//
// I isolated eleven routers on the test "not imported by routers.ts". That test
// is incomplete: a namespace can be called from the client as trpc.<name>.* with
// no visible server-side import. Re-auditing against client call sites found four
// that the UI actively depends on.
//
// modules.canAccessRoute is what RouteGuard asks before rendering any page, so
// with the namespace absent every route guard in the application was failing.
// modules also carries the platform-owner surface: listTenants, tenantConfig,
// setEnabledModules — 243 lines, 18 tenant predicates, no sql.raw, no insertId.
// It was never legacy code; it was isolated over one undefined import.
//
// The correct test is conjunctive: no registry import AND no client call AND no
// test reference.
// ─────────────────────────────────────────────────────────────────────────────
import { modulesRouter } from "./routers/modules";
import { auditLogsRouter } from "./routers/auditLogs";
import { auditLogRouter } from "./routers/auditLog";
import { auditReadinessRouter } from "./routers/auditReadiness";
import { matchingRouter } from "./routers/matching";
import {
  externalCustomerAccessRouter,
  externalCustomerPortalRouter,
} from "./routers/externalCustomerPortal";
import { isPlatformOwnerIdentity } from "./auth/platformOwner";
import { isPlatformSupportIdentity } from "./auth/platformSupport";

import { siteOperationsRouter } from "./routers/siteOperations";
import { operationalAlertsRouter } from "./routers/operationalAlerts";

export const appRouter = router({
  evidenceOperations: evidenceOperationsRouter,
  platformContent: platformContentRouter,
  whatsappInbox: whatsappInboxRouter,
  siteOperations: siteOperationsRouter,
  siteLive: siteLiveRouter,
  operationalAlerts: operationalAlertsRouter,
  auditReadiness: auditReadinessRouter,
  matching: matchingRouter,
  externalCustomerPortal: externalCustomerPortalRouter,
  externalCustomerAccess: externalCustomerAccessRouter,
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => {
      if (!opts.ctx.user) return null;
      return {
        ...opts.ctx.user,
        // Boolean capability only; the private owner allow-list never leaves the server.
        isPlatformOwner: isPlatformOwnerIdentity({
          id: opts.ctx.user.id,
          role: opts.ctx.user.role,
        }),
        isPlatformSupport: isPlatformSupportIdentity({
          id: opts.ctx.user.id,
          role: opts.ctx.user.role,
        }),
      };
    }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  dashboard: dashboardRouter,
  smartCapture: smartCaptureRouter,
  smartCaptureSpatial: smartCaptureSpatialRouter,
  tenantAdvisor: tenantAdvisorRouter,
  nativeMobile: nativeMobileRouter,

  shipments: shipmentsRouter,

  vehicles: vehiclesRouter,

  drivers: driversRouter,

  customers: customersRouter,
  // Carrier liability claims. The router, its million-riyal ceiling, and the
  // claim lifecycle were all written; the table did not exist and the namespace
  // was never registered, so no claim could ever be filed.
  insuranceClaims: insuranceClaimsRouter,
  modules: modulesRouter,
  auditLogs: auditLogsRouter,
  ownerAdmission: ownerAdmissionRouter,
  ownerRenter: ownerRenterRouter,
  ownerMaintenance: ownerMaintenanceRouter,
  operationalAssets: operationalAssetsRouter,
  customerRecognition: customerRecognitionRouter,
  serviceDevelopment: serviceDevelopmentRouter,
  ownerExecution: ownerExecutionBridgeRouter,
  subscriptionControl: subscriptionControlRouter,
  subscriptionsVault: subscriptionsVaultRouter,
  ownerSmartRead: ownerSmartReadRouter,
  decisionPulse: decisionPulseRouter,
  supportBridge: supportBridgeRouter,
  ingestion: ingestionCoreRouter,
  businessOnboarding: businessOnboardingRouter,
  sectorTemplateSetup: sectorTemplateSetupRouter,
  flexibleOnboarding: flexibleOnboardingRouter,
  operationalEvents: operationalEventsRouter,
  retailOperationalControls: retailOperationalControlsRouter,
  retailPurchaseWorkflow: retailPurchaseWorkflowRouter,
  retailConnectorContracts: retailConnectorContractsRouter,

  employees: router({
    list: admittedEnterpriseProcedure("hr", "hr")
      .input(
        z.object({
          page: z.number().int().min(1).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          search: z.string().trim().max(120).default(""),
          role: z.string().trim().max(32).default(""),
        })
      )
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db)
          throw new TRPCError({
            code: "SERVICE_UNAVAILABLE",
            message: "DATABASE_UNAVAILABLE",
          });
        const offset = (input.page - 1) * input.limit;
        const result = await db.execute(sql`
          SELECT id, name, phone, role, status, salary, vehicleid AS "vehicleId", createdat AS "createdAt"
          FROM employees
          WHERE tenant_id = ${ctx.tenantId}
            AND (${input.search} = '' OR name ILIKE ${`%${input.search}%`} OR COALESCE(phone, '') ILIKE ${`%${input.search}%`})
            AND (${input.role} = '' OR role = ${input.role})
          ORDER BY name ASC
          LIMIT ${input.limit} OFFSET ${offset}
        `);
        const count = await db.execute(sql`
          SELECT COUNT(*)::int AS total
          FROM employees
          WHERE tenant_id = ${ctx.tenantId}
            AND (${input.search} = '' OR name ILIKE ${`%${input.search}%`} OR COALESCE(phone, '') ILIKE ${`%${input.search}%`})
            AND (${input.role} = '' OR role = ${input.role})
        `);
        return {
          data: result.rows,
          total: Number(
            (count.rows[0] as { total?: unknown } | undefined)?.total ?? 0
          ),
        };
      }),
  }),

  spareParts: router({
    list: admittedEnterpriseProcedure("inventory", "inventory")
      .input(
        z.object({
          page: z.number().int().min(1).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          search: z.string().trim().max(120).default(""),
        })
      )
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db)
          throw new TRPCError({
            code: "SERVICE_UNAVAILABLE",
            message: "DATABASE_UNAVAILABLE",
          });
        const offset = (input.page - 1) * input.limit;
        const result = await db.execute(sql`
          SELECT id, sku AS "partNumber", name, category, quantity,
                 min_quantity AS "minStock", sell_price AS "unitPrice"
          FROM spare_parts
          WHERE tenant_id = ${ctx.tenantId}
            AND is_active = true
            AND (
              ${input.search} = ''
              OR name ILIKE ${`%${input.search}%`}
              OR sku ILIKE ${`%${input.search}%`}
              OR COALESCE(original_part_number, '') ILIKE ${`%${input.search}%`}
              OR COALESCE(category, '') ILIKE ${`%${input.search}%`}
            )
          ORDER BY category NULLS LAST, name
          LIMIT ${input.limit} OFFSET ${offset}
        `);
        const count = await db.execute(sql`
          SELECT COUNT(*)::int AS total
          FROM spare_parts
          WHERE tenant_id = ${ctx.tenantId}
            AND is_active = true
            AND (
              ${input.search} = ''
              OR name ILIKE ${`%${input.search}%`}
              OR sku ILIKE ${`%${input.search}%`}
              OR COALESCE(original_part_number, '') ILIKE ${`%${input.search}%`}
              OR COALESCE(category, '') ILIKE ${`%${input.search}%`}
            )
        `);
        return {
          data: result.rows,
          total: Number(
            (count.rows[0] as { total?: unknown } | undefined)?.total ?? 0
          ),
        };
      }),
  }),

  invoices: router({
    list: admittedEnterpriseProcedure("accounting", "accounting")
      .input(z.object({
        page: z.number().int().min(1).max(1_000_000).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        search: z.string().trim().max(120).default(""),
        status: z.string().trim().max(32).default(""),
      }).strict())
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
        // Preserve stored status separately. A partial payment is a derived
        // observation, not an update to the invoice or its payment records.
        const result = await db.execute(sql`
          WITH summary AS (
            SELECT i.id, i.invoicenumber AS "invoiceNumber", i.customerid AS "customerId",
                   i.amount, COALESCE(i.tax,0) AS tax, i.status, i.duedate::date::text AS "dueDate",
                   i.paidat AS "paidAt", i.createdat::date::text AS "createdAt", c.name AS "customerName",
                   i.amount + COALESCE(i.tax,0) AS gross,
                   COALESCE(paid.received,0) AS received
            FROM invoices i
            LEFT JOIN customers c ON c.id = i.customerid AND c.tenant_id = i.tenant_id
            LEFT JOIN LATERAL (
              SELECT SUM(p.amount) AS received FROM payments p
              WHERE p.tenant_id = i.tenant_id AND p.invoice_id = i.id
                AND (p.customer_id IS NULL OR p.customer_id = i.customerid)
                AND p.payment_status = 'PAID' AND p.currency = 'SAR'
                AND p.amount > 0 AND p.amount <> 'NaN'::numeric
            ) paid ON true
            WHERE i.tenant_id = ${ctx.tenantId}
              AND (${input.search} = '' OR i.invoicenumber ILIKE ${`%${input.search}%`}
                OR COALESCE(c.name, '') ILIKE ${`%${input.search}%`})
          ), reviewed AS (
            SELECT *, CASE
              WHEN status IN ('draft','cancelled') THEN 'excluded'
              WHEN received > gross THEN 'excess'
              WHEN received = gross THEN 'covered'
              WHEN received > 0 THEN 'partial'
              ELSE 'unmatched' END AS "paymentState",
              CASE WHEN status NOT IN ('draft','cancelled') THEN GREATEST(gross-received,0) END AS remaining,
              GREATEST(received-gross,0) AS excess
            FROM summary
          )
          SELECT *, COUNT(*) OVER()::int AS "totalRows"
          FROM reviewed
          WHERE ${input.status} = '' OR status = ${input.status} OR "paymentState" = ${input.status}
          ORDER BY "createdAt" DESC, id DESC
          LIMIT ${input.limit} OFFSET ${(input.page - 1) * input.limit}
        `);
        const data = result.rows as Array<{
          id: number; invoiceNumber: string; customerId: number | null; customerName: string | null;
          amount: string; tax: string; gross: string; received: string; remaining: string | null; excess: string;
          status: string; paymentState: string; dueDate: string | null; createdAt: string;
          paidAt: string | null; totalRows: number;
        }>;
        return { data, total: Number(data[0]?.totalRows ?? 0) };
      }),

    details: admittedEnterpriseProcedure("accounting", "accounting")
      .input(z.object({ invoiceId: z.number().int().positive().max(2147483647) }).strict())
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
        // The canonical invoice has no line table. Only show sales order
        // evidence via actual same-tenant posted receipts, never by name or amount.
        const limit = 2000;
        const result = await db.execute(sql`
          WITH invoice AS (
            SELECT id, customerid, tenant_id FROM invoices
            WHERE tenant_id = ${ctx.tenantId} AND id = ${input.invoiceId}
          ), receipts AS (
            SELECT p.id, p.tenant_id, p.sales_order_id, p.paid_at, p.amount::text AS amount,
                   COALESCE(NULLIF(btrim(p.reference_number),''),p.external_id) AS reference,
                   p.payment_method AS method, i.customerid
            FROM invoice i JOIN payments p ON p.tenant_id = i.tenant_id AND p.invoice_id = i.id
            WHERE (p.customer_id IS NULL OR p.customer_id = i.customerid)
              AND p.payment_status = 'PAID' AND p.currency = 'SAR'
              AND p.amount > 0 AND p.amount <> 'NaN'::numeric
          ), orders AS (
            SELECT DISTINCT s.id, s.tenant_id, s.sale_number
            FROM receipts r JOIN sales_orders s ON s.tenant_id = r.tenant_id AND s.id = r.sales_order_id
              AND s.customer_id IS NOT DISTINCT FROM r.customerid
              AND s.status NOT IN ('draft','cancelled')
          ), payments_view AS (
            SELECT r.reference, r.method, r.amount, s.sale_number AS "orderNumber",
                   to_char(to_timestamp(r.paid_at / 1000.0) AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS date
            FROM receipts r LEFT JOIN orders s ON s.id = r.sales_order_id AND s.tenant_id = r.tenant_id
            ORDER BY r.paid_at NULLS LAST, r.id LIMIT ${limit + 1}
          ), items_view AS (
            SELECT s.sale_number AS "orderNumber", l.description, l.quantity::text, l.returned_qty::text AS returned,
                   l.unit_price::text AS price, l.discount::text, l.vat_rate::text AS "vatRate", l.line_total::text AS total
            FROM orders s JOIN sales_order_lines l ON l.sales_order_id = s.id AND l.tenant_id = s.tenant_id
            ORDER BY s.id, l.id LIMIT ${limit + 1}
          )
          SELECT COALESCE((SELECT jsonb_agg(p) FROM payments_view p), '[]'::jsonb) AS payments,
                 COALESCE((SELECT jsonb_agg(l) FROM items_view l), '[]'::jsonb) AS items
          FROM invoice
        `);
        const detail = result.rows[0] as {
          payments: Array<{ date: string | null; reference: string; method: string; amount: string; orderNumber: string | null }>;
          items: Array<{ orderNumber: string; description: string; quantity: string; returned: string; price: string; discount: string; vatRate: string; total: string }>;
        } | undefined;
        if (!detail) throw new TRPCError({ code: "NOT_FOUND", message: "الفاتورة غير متاحة" });
        if (detail.payments.length > limit || detail.items.length > limit)
          throw new TRPCError({ code: "BAD_REQUEST", message: "تتجاوز التفاصيل حد عرض 2000 دفعة أو بند. لم تُعرض بيانات جزئية." });
        return detail;
      }),
  }),

  trips: tripsRouter,

  // BND-37: ILM — Information Lifecycle Management
  ilm: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      requireAdmin(ctx);
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "DB unavailable",
        });
      const events = await db
        .select()
        .from(ilmEvents)
        .where(eq(ilmEvents.tenantId, ctx.tenantId))
        .orderBy(desc(ilmEvents.createdAt))
        .limit(100);
      const total = events.length;
      const byType: Record<string, number> = {};
      for (const e of events) {
        byType[e.entityType] = (byType[e.entityType] || 0) + 1;
      }
      return { events, summary: { total, byType } };
    }),
    create: protectedProcedure
      .input(
        z.object({
          eventType: z.string(),
          entityType: z.string(),
          entityId: z.string(),
          fromState: z.string().optional(),
          toState: z.string(),
          retentionDays: z.number().default(2555),
          metadata: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        requireAdmin(ctx);
        const db = await getDb();
        if (!db)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "DB unavailable",
          });
        await db.insert(ilmEvents).values({
          tenantId: ctx.tenantId,
          eventType: input.eventType,
          entityType: input.entityType,
          entityId: input.entityId,
          fromState: input.fromState,
          toState: input.toState,
          triggeredBy: ctx.user!.openId ?? "system",
          retentionDays: input.retentionDays,
          metadata: input.metadata ?? null,
          expiresAt: new Date(Date.now() + input.retentionDays * 86400000),
        });
        return { success: true };
      }),
  }),

  // BND-36: DLQ — Dead Letter Queue
  dlq: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      requireAdmin(ctx);
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "DB unavailable",
        });
      const messages = await db
        .select()
        .from(deadLetterQueue)
        .where(eq(deadLetterQueue.tenantId, ctx.tenantId))
        .orderBy(desc(deadLetterQueue.createdAt))
        .limit(100);
      const pending = messages.filter(m => m.status === "pending").length;
      const resolved = messages.filter(m => m.status === "resolved").length;
      return { messages, total: messages.length, pending, resolved };
    }),
    retry: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        requireAdmin(ctx);
        const db = await getDb();
        if (!db)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "DB unavailable",
          });
        const updated = await db
          .update(deadLetterQueue)
          .set({ status: "retrying", attemptCount: 1 })
          .where(
            and(
              eq(deadLetterQueue.id, input.id),
              eq(deadLetterQueue.tenantId, ctx.tenantId)
            )
          )
          .returning({ id: deadLetterQueue.id });
        if (updated.length === 0)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Message not found",
          });
        return { success: true };
      }),
    resolve: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        requireAdmin(ctx);
        const db = await getDb();
        if (!db)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "DB unavailable",
          });
        const updated = await db
          .update(deadLetterQueue)
          .set({
            status: "resolved",
            resolvedBy: ctx.user!.openId ?? "admin",
            resolvedAt: new Date(),
          })
          .where(
            and(
              eq(deadLetterQueue.id, input.id),
              eq(deadLetterQueue.tenantId, ctx.tenantId)
            )
          )
          .returning({ id: deadLetterQueue.id });
        if (updated.length === 0)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Message not found",
          });
        return { success: true };
      }),
  }),

  // BND-35: Sensitive Data Audit
  sensitiveData: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      requireAdmin(ctx);
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "DB unavailable",
        });
      const records = await db
        .select()
        .from(sensitiveDataAudit)
        .where(eq(sensitiveDataAudit.tenantId, ctx.tenantId))
        .orderBy(desc(sensitiveDataAudit.createdAt))
        .limit(100);
      const byClass: Record<string, number> = {};
      for (const r of records) {
        byClass[r.classification] = (byClass[r.classification] || 0) + 1;
      }
      return { records, total: records.length, byClassification: byClass };
    }),
    log: protectedProcedure
      .input(
        z.object({
          fieldPath: z.string(),
          classification: z.enum([
            "PII",
            "FINANCIAL",
            "HEALTH",
            "LEGAL",
            "CONFIDENTIAL",
          ]),
          accessType: z.enum(["READ", "WRITE", "DELETE", "EXPORT"]),
          purpose: z.string().optional(),
          ipAddress: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        requireAdmin(ctx);
        const db = await getDb();
        if (!db)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "DB unavailable",
          });
        await db.insert(sensitiveDataAudit).values({
          tenantId: ctx.tenantId,
          fieldPath: input.fieldPath,
          classification: input.classification,
          accessedBy: ctx.user!.openId ?? "system",
          accessType: input.accessType,
          purpose: input.purpose,
          ipAddress: input.ipAddress,
          encryptionAlgo: "AES-256-GCM",
          masked: true,
        });
        return { success: true };
      }),
  }),

  // BND-32: System Contracts
  contracts: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      requireAdmin(ctx);
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "DB unavailable",
        });
      const items = await db
        .select()
        .from(systemContracts)
        .where(eq(systemContracts.tenantId, ctx.tenantId))
        .orderBy(desc(systemContracts.createdAt));
      const active = items.filter(c => c.status === "ACTIVE").length;
      const broken = items.filter(c => c.status === "BROKEN").length;
      return { contracts: items, total: items.length, active, broken };
    }),
    create: protectedProcedure
      .input(
        z.object({
          contractId: z.string(),
          provider: z.string(),
          consumer: z.string(),
          version: z.string().default("1.0.0"),
          status: z
            .enum(["ACTIVE", "DEPRECATED", "DRAFT", "BROKEN"])
            .default("DRAFT"),
        })
      )
      .mutation(async ({ ctx, input }) => {
        requireAdmin(ctx);
        const db = await getDb();
        if (!db)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "DB unavailable",
          });
        await db
          .insert(systemContracts)
          .values({
            tenantId: ctx.tenantId,
            contractId: input.contractId,
            provider: input.provider,
            consumer: input.consumer,
            version: input.version,
            status: input.status,
            lastValidatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [systemContracts.tenantId, systemContracts.contractId],
            set: { status: input.status, version: input.version },
          });
        return { success: true };
      }),
  }),

  // BND-30: Context Map — reads from DB tables to build real context map
  contextMap: router({
    get: protectedProcedure.query(async ({ ctx }) => {
      requireAdmin(ctx);
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "DB unavailable",
        });
      const contracts = await db
        .select()
        .from(systemContracts)
        .where(eq(systemContracts.tenantId, ctx.tenantId));
      const contexts = [
        {
          id: "logistics",
          name: "اللوجستيات",
          tables: ["shipments", "trips", "vehicles"],
          status: "active",
        },
        {
          id: "hr",
          name: "الموارد البشرية",
          tables: ["employees"],
          status: "active",
        },
        {
          id: "finance",
          name: "المالية",
          tables: ["invoices"],
          status: "active",
        },
        {
          id: "inventory",
          name: "المخزون",
          tables: ["spare_parts"],
          status: "active",
        },
        { id: "crm", name: "العملاء", tables: ["customers"], status: "active" },
        {
          id: "iam",
          name: "الهوية والصلاحيات",
          tables: ["users"],
          status: "active",
        },
      ];
      return {
        contexts,
        bridges: contracts.map(c => ({
          from: c.provider,
          to: c.consumer,
          contract: c.contractId,
          status: c.status,
        })),
      };
    }),
  }),

  // BND-38-41: Reliability (DST, TLA, Property, Chaos) — reads real test results
  reliability: router({
    status: protectedProcedure.query(async ({ ctx }) => {
      requireAdmin(ctx);
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "DB unavailable",
        });
      const dlqItems = await db
        .select()
        .from(deadLetterQueue)
        .where(eq(deadLetterQueue.tenantId, ctx.tenantId));
      const ilmItems = await db
        .select()
        .from(ilmEvents)
        .where(eq(ilmEvents.tenantId, ctx.tenantId));
      return {
        dst: {
          status: "not_evaluated",
          failures: dlqItems.filter(m => m.status === "pending").length,
        },
        tla: { status: "not_evaluated" },
        propertyTests: { status: "not_evaluated" },
        chaos: { status: "not_evaluated", ilmEvents: ilmItems.length },
      };
    }),
  }),

  // BND-42-45: Security (eBPF, TEE, Attestation, PQC) — reads real audit data
  security: router({
    status: protectedProcedure.query(async ({ ctx }) => {
      requireAdmin(ctx);
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "DB unavailable",
        });
      const auditRecords = await db
        .select()
        .from(sensitiveDataAudit)
        .where(eq(sensitiveDataAudit.tenantId, ctx.tenantId))
        .orderBy(desc(sensitiveDataAudit.createdAt))
        .limit(10);
      return {
        ebpf: { status: "not_configured" },
        tee: { status: "not_configured" },
        attestation: { status: "not_evaluated" },
        pqc: { status: "not_configured" },
        recentAudit: auditRecords,
        summary: {
          totalAuditEvents: auditRecords.length,
          piiAccess: auditRecords.filter(r => r.classification === "PII")
            .length,
        },
      };
    }),
  }),
  aiOrchestrator: aiOrchestratorRouter,
  accounting: accountingRouter,
  accountingBaseline: accountingBaselineRouter,
  inventory: inventoryRouter,
  manufacturing: manufacturingRouter,
  hr: hrRouter,
  projects: projectsRouter,
  documents: documentsRouter,
  agriculture: agricultureRouter,
  monitoring: monitoringRouter,
  appModules: appModulesRouter,
  integrations: integrationsRouter,
  aiProviders: aiProvidersRouter,
  msOAuth: msOAuthRouter,
  platformMonitor: platformMonitorRouter,
  platformObserver: platformObserverRouter,
  voice: voiceRouter,
  sourceStore: sourceStoreRouter,
  logisticsAccounting: logisticsAccountingRouter,
  refreshPipeline: refreshPipelineRouter,
  sourceAgent: sourceAgentRouter,
  agentGovernance: agentGovernanceRouter,
  storagePresign: storagePresignRouter,
  chat: chatRouter,
  apiKeys: apiKeysRouter,
  chartOfAccounts: chartOfAccountsRouter,
  auditLog: auditLogRouter,
});

// ── BND-30→45: Owner/Admin procedures ──
// Helper: require admin role
function requireAdmin(ctx: { user: { role?: string } | null | undefined }) {
  if (!ctx.user || ctx.user.role !== "admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Admin access required",
    });
  }
}

export type AppRouter = typeof appRouter;

