import { resolveTenantId } from "./_helpers";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { customers } from "../../drizzle/schema";
import { getDb } from "../db";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { listInput, buildListFilters, pageOffset, countRows, requireDb } from "./_pagination";

const crmProcedure = admittedEnterpriseProcedure("crm", "crm");
const logisticsProcedure = admittedEnterpriseProcedure("logistics", "fleet");

export const customersRouter = router({
  /**
   * Paginated list. The client sends { page, limit, search, status } and renders
   * a page count from data.total, so returning a bare array left every list screen
   * blank with a NaN pager. Filters and count share one predicate whose first
   * clause is the tenant, so the row set and the total agree and neither can widen
   * past the caller's organisation.
   */
  list: crmProcedure
    .input(listInput)
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const where = buildListFilters({
        tenantColumn: customers.tenantId,
        tenantId,
        searchColumns: [customers.name, customers.phone, customers.email, customers.city],
        statusColumn: customers.status,
        input,
      });
      const [data, total] = await Promise.all([
        db.select().from(customers).where(where)
          .orderBy(customers.id)
          .limit(input.limit)
          .offset(pageOffset(input)),
        countRows(db, customers, where),
      ]);
      return { data, total, page: input.page, limit: input.limit };
    }),

  /** Minimal active-customer projection used by shipment creation. */
  shipmentOptions: logisticsProcedure.query(async ({ ctx }) => {
    const db = requireDb(await getDb());
    const tenantId = resolveTenantId(ctx.user);
    return db
      .select({ id: customers.id, name: customers.name })
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.status, "active")));
  }),

  get: crmProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const rows = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, input.id), eq(customers.tenantId, tenantId)))
        .limit(1);
      return rows[0] ?? null;
    }),

  create: crmProcedure
    .input(z.object({
      name: z.string().trim().min(1).max(255),
      customerType: z.enum(["individual", "company"]).default("company"),
      commercialRegNo: z.string().trim().max(20).optional(),
      vatNumber: z.string().trim().max(20).optional(),
      contactName: z.string().trim().max(255).optional(),
      phone: z.string().trim().max(20).optional(),
      email: z.string().trim().email().max(320).optional(),
      city: z.string().trim().max(100).optional(),
      address: z.string().trim().max(2_000).optional(),
      creditLimit: z.number().nonnegative().optional(),
      paymentTermsDays: z.number().int().min(0).max(3650).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      // insertId is a MySQL result property; PostgreSQL returns the row.
      const inserted = await db
        .insert(customers)
        .values({
          tenantId,
          name: input.name,
          type: input.customerType,
          commercialRegNo: input.commercialRegNo ?? null,
          vatNumber: input.vatNumber ?? null,
          contactName: input.contactName ?? null,
          phone: input.phone ?? null,
          email: input.email ?? null,
          city: input.city ?? null,
          address: input.address ?? null,
          creditLimit: input.creditLimit === undefined ? "0" : String(input.creditLimit),
          paymentTermsDays: input.paymentTermsDays ?? 0,
        })
        .returning({ id: customers.id });
      const id = inserted[0]?.id;
      if (!id) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "تعذر إنشاء العميل",
        });
      }
      return { id };
    }),

  update: crmProcedure
    .input(z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(255).optional(),
      customerType: z.enum(["individual", "company"]).optional(),
      commercialRegNo: z.string().trim().max(20).nullable().optional(),
      vatNumber: z.string().trim().max(20).nullable().optional(),
      contactName: z.string().trim().max(255).nullable().optional(),
      phone: z.string().trim().max(20).optional(),
      email: z.string().trim().email().max(320).optional(),
      city: z.string().trim().max(100).nullable().optional(),
      address: z.string().trim().max(2_000).nullable().optional(),
      status: z.enum(["active", "inactive", "blocked"]).optional(),
      creditLimit: z.number().nonnegative().optional(),
      paymentTermsDays: z.number().int().min(0).max(3650).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const { id, customerType, creditLimit, ...data } = input;
      await db
        .update(customers)
        .set({
          ...data,
          ...(customerType === undefined ? {} : { type: customerType }),
          ...(creditLimit === undefined ? {} : { creditLimit: String(creditLimit) }),
        })
        .where(and(eq(customers.id, id), eq(customers.tenantId, tenantId)));
      return { success: true };
    }),

  stats: crmProcedure.query(async ({ ctx }) => {
    const db = requireDb(await getDb());
    const tenantId = resolveTenantId(ctx.user);
    const [totalRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(customers)
      .where(eq(customers.tenantId, tenantId));
    const [activeRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.status, "active")));
    return {
      total: Number(totalRow?.count ?? 0),
      active: Number(activeRow?.count ?? 0),
    };
  }),
});
