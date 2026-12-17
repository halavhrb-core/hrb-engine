import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure } from "../_core/trpc";
import { requireDb } from "./_helpers";
import { workshopAccess, workshopLineLimit, workshopPageSize, workshopRow } from "../../shared/workshop-read";

// /sectors/maintenance requires the maintenance module and inventory grant.
// The platform owner's factory maintenance namespace stays separate.
export const workshopOrders = admittedEnterpriseProcedure("maintenance", "inventory")
  .input(z.object({
    scope: z.string().min(1).max(64),
    search: z.string().trim().max(64),
    page: z.number().int().min(1).max(1000000),
  }).strict())
  .query(async ({ ctx, input }) => {
    const { tenantId, enterpriseAccess } = ctx;
    const access = workshopAccess(enterpriseAccess.enabledModules, enterpriseAccess.permissions);
    if (tenantId !== input.scope || enterpriseAccess.tenantId !== tenantId || !access.read) {
      throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية عرض أوامر الورشة." });
    }
    const db = await requireDb();
    const hasAssets = access.assets && (await db.execute(sql`
      SELECT to_regclass('public.assets') IS NOT NULL AS available
    `)).rows[0]?.available === true;
    const fleetJoin = access.fleet ? sql`
      LEFT JOIN vehicles v ON v.tenant_id=w.tenant_id AND v.id=w.vehicle_id
    ` : sql``;
    // The current schema has no asset FK. A plate match is only a candidate.
    const assetJoin = hasAssets ? sql`
      LEFT JOIN assets a ON a.tenant_id=w.tenant_id AND a.plate=v.platenumber
        AND NULLIF(btrim(v.platenumber),'') IS NOT NULL
    ` : sql``;
    const result = await db.execute(sql`
      SELECT w.id::text AS id, w.work_order_number, w.status,
        ${access.fleet ? sql`v.platenumber` : sql`NULL::text`} AS plate,
        ${hasAssets ? sql`a.asset_number` : sql`NULL::text`} AS asset_number,
        COALESCE((
          SELECT jsonb_agg(to_jsonb(line) ORDER BY line.id::bigint) FROM (
            SELECT wp.id::text AS id, p.name, wp.quantity,
              ${access.pricing ? sql`wp.unit_price::text` : sql`NULL::text`} AS price,
              r.status AS reservation
            FROM workshop_order_parts wp
            LEFT JOIN spare_parts p ON p.tenant_id=wp.tenant_id AND p.id=wp.part_id
            LEFT JOIN spare_part_reservations r ON r.tenant_id=wp.tenant_id AND r.id=wp.reservation_id
              AND r.work_order_id=w.id AND r.part_id=p.id AND r.quantity=wp.quantity
              AND r.vehicle_id IS NOT DISTINCT FROM w.vehicle_id
            WHERE wp.tenant_id=w.tenant_id AND wp.work_order_id=w.id
            ORDER BY wp.id LIMIT ${workshopLineLimit+1}
          ) line
        ),'[]'::jsonb) AS lines
      FROM workshop_orders w ${fleetJoin} ${assetJoin}
      WHERE w.tenant_id=${tenantId}
        AND (${input.search}='' OR strpos(lower(w.work_order_number),lower(${input.search}))>0)
      ORDER BY w.created_at DESC, w.id DESC
      LIMIT ${workshopPageSize+1} OFFSET ${(input.page-1)*workshopPageSize}
    `);
    const orders = result.rows as Record<string, unknown>[];
    return {
      tenantId, search: input.search, page: input.page, fleet: access.fleet, assets: access.assets,
      hasAssets, pricing: access.pricing, hasMore: orders.length > workshopPageSize,
      items: orders.slice(0, workshopPageSize).map(order => workshopRow(order, access)),
    };
  });
