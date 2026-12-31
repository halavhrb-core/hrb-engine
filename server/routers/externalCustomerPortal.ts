import { TRPCError } from "@trpc/server";
import { and, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { customers, externalCustomerAccess, invoices, shipments } from "../../drizzle/schema";
import { tenantProcedure, enterpriseAdminProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

const accessState = z.enum(["ACTIVE", "SUSPENDED", "REVOKED"]);

async function activeCustomerId(tenantId: string, userId: number): Promise<number> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
  const rows = await db
    .select({ customerId: externalCustomerAccess.customerId })
    .from(externalCustomerAccess)
    .where(and(
      eq(externalCustomerAccess.tenantId, tenantId),
      eq(externalCustomerAccess.userId, userId),
      eq(externalCustomerAccess.accessState, "ACTIVE"),
    ))
    .limit(2);
  if (rows.length !== 1) {
    // Fail closed for both absent and ambiguous mappings. A portal identity must
    // name one customer record; it can never select one via a URL parameter.
    throw new TRPCError({ code: "FORBIDDEN", message: "لا توجد علاقة مستفيد نشطة ومحددة لهذا الحساب" });
  }
  return rows[0]!.customerId;
}

const externalCustomerProcedure = tenantProcedure.use(async ({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: "يرجى تسجيل الدخول" });
  const customerId = await activeCustomerId(ctx.tenantId, ctx.user.id);
  return next({ ctx: { ...ctx, externalCustomerId: customerId } });
});

function externalPortalContext(ctx: { tenantId?: string; externalCustomerId?: number }) {
  if (!ctx.tenantId || !ctx.externalCustomerId) throw new TRPCError({ code: "FORBIDDEN", message: "تعذر تحديد نطاق المستفيد" });
  return { tenantId: ctx.tenantId, customerId: ctx.externalCustomerId };
}

export const externalCustomerPortalRouter = router({
  overview: externalCustomerProcedure.query(async ({ ctx }) => {
    const { tenantId, customerId } = externalPortalContext(ctx);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
    const customer = await db.select({ id: customers.id, name: customers.name })
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)))
      .limit(1);
    if (!customer[0]) throw new TRPCError({ code: "FORBIDDEN", message: "علاقة المستفيد غير صالحة" });
    return { customer: customer[0] };
  }),

  listShipments: externalCustomerProcedure
    .input(z.object({ page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(50).default(20), search: z.string().trim().max(64).optional() }))
    .query(async ({ ctx, input }) => {
      const { tenantId, customerId } = externalPortalContext(ctx);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      const filters = [eq(shipments.tenantId, tenantId), eq(shipments.customerId, customerId)];
      if (input.search) {
        filters.push(or(
          ilike(shipments.trackingNumber, `%${input.search}%`),
          ilike(shipments.origin, `%${input.search}%`),
          ilike(shipments.destination, `%${input.search}%`),
        )!);
      }
      const where = and(...filters);
      const [data, count] = await Promise.all([
        db.select({
          id: shipments.id,
          trackingNumber: shipments.trackingNumber,
          status: shipments.status,
          origin: shipments.origin,
          destination: shipments.destination,
          insuranceActive: shipments.insuranceActive,
          createdAt: shipments.createdAt,
          deliveredAt: shipments.deliveredAt,
        }).from(shipments).where(where).orderBy(desc(shipments.createdAt)).limit(input.limit).offset((input.page - 1) * input.limit),
        db.select({ count: sql<number>`count(*)::int` }).from(shipments).where(where),
      ]);
      return { data, total: Number(count[0]?.count ?? 0), page: input.page, limit: input.limit };
    }),

  listInvoices: externalCustomerProcedure
    .input(z.object({ page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(50).default(20) }))
    .query(async ({ ctx, input }) => {
      const { tenantId, customerId } = externalPortalContext(ctx);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      const where = and(eq(invoices.tenantId, tenantId), eq(invoices.customerId, customerId));
      const [data, count] = await Promise.all([
        db.select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, amount: invoices.amount, tax: invoices.tax, status: invoices.status, dueDate: invoices.dueDate, paidAt: invoices.paidAt, createdAt: invoices.createdAt })
          .from(invoices).where(where).orderBy(desc(invoices.createdAt)).limit(input.limit).offset((input.page - 1) * input.limit),
        db.select({ count: sql<number>`count(*)::int` }).from(invoices).where(where),
      ]);
      return { data, total: Number(count[0]?.count ?? 0), page: input.page, limit: input.limit };
    }),
});

type PortalTransaction = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "execute">;

async function checkActivation(
  tx: PortalTransaction, tenantId: string, userId: number, customerId: number,
) {
  // Acquire the same beneficiary lock for grants and resumptions, even for
  // different customer links. Keep membership and customer stable until commit.
  const verified = await tx.execute(sql`
    SELECT u.id FROM users u
    JOIN tenant_memberships tm ON tm.user_open_id = u.openid AND tm.tenant_id = u.tenant_id
    JOIN customers c ON c.tenant_id = u.tenant_id AND c.id = ${customerId}
    WHERE u.id = ${userId} AND u.tenant_id = ${tenantId}
      AND u.status = 'active' AND tm.status = 'active' AND c.status = 'active'
    FOR UPDATE OF u FOR SHARE OF tm, c
  `);
  if (verified.rows.length !== 1) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "تعذّر التحقق من نشاط العميل والحساب وعضويته في المؤسسة" });
  }
  // A separate statement after taking the lock sees a competing commit.
  const other = await tx.execute(sql`
    SELECT 1 FROM external_customer_access
    WHERE tenant_id = ${tenantId} AND user_id = ${userId}
      AND customer_id <> ${customerId} AND access_state = 'ACTIVE' LIMIT 1
  `);
  if (other.rows.length) {
    throw new TRPCError({ code: "CONFLICT", message: "الحساب مرتبط بعميل آخر. راجع الرابط النشط أولًا." });
  }
}

export const externalCustomerAccessRouter = router({
  list: enterpriseAdminProcedure("admin", "admin").query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
    return db.select({
      id: externalCustomerAccess.id,
      customerId: externalCustomerAccess.customerId,
      userId: externalCustomerAccess.userId,
      accessState: externalCustomerAccess.accessState,
      customerName: customers.name,
      updatedAt: externalCustomerAccess.updatedAt,
      grantedAt: externalCustomerAccess.grantedAt,
      revokedAt: externalCustomerAccess.revokedAt,
    }).from(externalCustomerAccess)
      .innerJoin(customers, and(eq(customers.id, externalCustomerAccess.customerId), eq(customers.tenantId, externalCustomerAccess.tenantId)))
      .where(eq(externalCustomerAccess.tenantId, ctx.user.tenantId));
  }),

  grant: enterpriseAdminProcedure("admin", "admin")
    .input(z.object({ customerId: z.number().int().positive(), userId: z.number().int().positive() }).strict())
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.id === input.userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكنك منح رابط لحسابك الشخصي" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      const tenantId = ctx.user.tenantId;
      await db.transaction(async tx => {
        await checkActivation(tx, tenantId, input.userId, input.customerId);
        const now = Date.now();
        await tx.execute(sql`INSERT INTO external_customer_access
          (tenant_id, customer_id, user_id, access_state, granted_by, granted_at, updated_at)
          VALUES (${tenantId}, ${input.customerId}, ${input.userId}, 'ACTIVE', ${ctx.user.id}, ${now}, ${now})
          ON CONFLICT (tenant_id, customer_id, user_id) DO UPDATE SET
            access_state = 'ACTIVE', granted_by = EXCLUDED.granted_by, granted_at = EXCLUDED.granted_at,
            revoked_by = NULL, revoked_at = NULL,
            updated_at = GREATEST(external_customer_access.updated_at + 1, EXCLUDED.updated_at)`);
      }, { isolationLevel: "read committed" });
      return { success: true as const };
    }),

  setState: enterpriseAdminProcedure("admin", "admin")
    .input(z.object({
      id: z.number().int().positive().safe(), state: accessState,
      expectedUpdatedAt: z.number().int().nonnegative().safe(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      const tenantId = ctx.user.tenantId;
      const scope = and(
        eq(externalCustomerAccess.id, input.id),
        eq(externalCustomerAccess.tenantId, tenantId),
        ne(externalCustomerAccess.userId, ctx.user.id),
        eq(externalCustomerAccess.updatedAt, input.expectedUpdatedAt),
        input.state === "REVOKED" ? ne(externalCustomerAccess.accessState, "REVOKED") :
          eq(externalCustomerAccess.accessState, input.state === "ACTIVE" ? "SUSPENDED" : "ACTIVE"),
      );
      await db.transaction(async tx => {
        // Only resumption requires current membership. A stale account must
        // still be possible to suspend or revoke. Lock the user before updating
        // the link, in the same order as grant, then recheck the version.
        if (input.state === "ACTIVE") {
          const [link] = await tx.select({
            userId: externalCustomerAccess.userId, customerId: externalCustomerAccess.customerId,
          }).from(externalCustomerAccess).where(scope);
          if (!link) throw new TRPCError({ code: "NOT_FOUND", message: "الرابط غير متاح أو تغيّر. حدّث القائمة." });
          await checkActivation(tx, tenantId, link.userId, link.customerId);
        }
        const now = Date.now();
        const result = await tx.update(externalCustomerAccess).set({
          accessState: input.state,
          revokedBy: input.state === "ACTIVE" ? null : ctx.user.id,
          revokedAt: input.state === "ACTIVE" ? null : now,
          updatedAt: Math.max(now, input.expectedUpdatedAt + 1),
        }).where(scope).returning({ id: externalCustomerAccess.id });
        if (!result[0]) throw new TRPCError({ code: "NOT_FOUND", message: "الرابط غير متاح أو تغيّر. حدّث القائمة." });
      }, { isolationLevel: "read committed" });
      return { success: true as const };
    }),
});
