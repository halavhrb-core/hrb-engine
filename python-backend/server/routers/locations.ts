import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { locations } from "../../drizzle/schema";
import type { ModuleCode } from "../../shared/enterprise-modules";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import { getDb } from "../db";
import { enterpriseProcedure, router } from "../_core/trpc";

const locationsProcedure = enterpriseProcedure("locations", "locations");
const locationType = z.enum(["branch", "warehouse", "factory", "farm", "store", "checkpoint"]);
type LocationType = z.infer<typeof locationType>;

const TYPE_ACCESS: Partial<Record<LocationType, { module: ModuleCode; permission: string }>> = {
  factory: { module: "manufacturing", permission: "manufacturing" },
  farm: { module: "agriculture", permission: "agriculture" },
  store: { module: "retail", permission: "retail" },
};

export const locationsRouter = router({
  list: locationsProcedure
    .input(z.object({ type: locationType.optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return [];
      const tenantId = resolveTenantId(ctx.user);
      const conditions = [eq(locations.tenantId, tenantId)];
      if (input?.type) conditions.push(eq(locations.type, input.type));
      return db.select().from(locations).where(and(...conditions));
    }),

  get: locationsProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return null;
      const tenantId = resolveTenantId(ctx.user);
      const rows = await db
        .select()
        .from(locations)
        .where(and(eq(locations.id, input.id), eq(locations.tenantId, tenantId)))
        .limit(1);
      return rows[0] ?? null;
    }),

  create: locationsProcedure
    .input(z.object({
      name: z.string().trim().min(1).max(255),
      type: locationType,
      code: z.string().trim().max(50).optional(),
      city: z.string().trim().max(100).optional(),
      address: z.string().trim().max(2_000).optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      radius: z.number().positive().max(100_000).optional(),
      capacity: z.string().trim().max(100).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      const sectorAccess = TYPE_ACCESS[input.type];

      if (sectorAccess) {
        await assertEnterpriseAccess(ctx.user, sectorAccess.module, sectorAccess.permission);
      }

      const result = await db.insert(locations).values({ ...input, tenantId });
      return { id: result[0].insertId };
    }),

  update: locationsProcedure
    .input(z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(255).optional(),
      city: z.string().trim().max(100).optional(),
      address: z.string().trim().max(2_000).optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      status: z.enum(["active", "inactive", "archived"]).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      const { id, ...data } = input;
      await db
        .update(locations)
        .set(data)
        .where(and(eq(locations.id, id), eq(locations.tenantId, tenantId)));
      return { success: true };
    }),
});
