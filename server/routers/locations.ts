import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { locations } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";

export const locationsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(locations).where(eq(locations.tenantId, tenantId));
  }),

  get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(locations).where(and(eq(locations.id, input.id), eq(locations.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),

  create: protectedProcedure.input(z.object({
    name: z.string().min(1),
    type: z.enum(["branch", "warehouse", "factory", "farm", "store", "checkpoint"]),
    code: z.string().optional(),
    city: z.string().optional(),
    address: z.string().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
    radius: z.number().optional(),
    capacity: z.string().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const result = await db.insert(locations).values({ ...input, tenantId });
    return { id: result[0].insertId };
  }),

  update: protectedProcedure.input(z.object({
    id: z.number(),
    name: z.string().optional(),
    city: z.string().optional(),
    address: z.string().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
    status: z.enum(["active", "inactive", "archived"]).optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const { id, ...data } = input;
    await db.update(locations).set(data).where(and(eq(locations.id, id), eq(locations.tenantId, tenantId)));
    return { success: true };
  }),
});
