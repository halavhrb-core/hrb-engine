import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

const monitoringProcedure = admittedEnterpriseProcedure("monitoring", "monitoring");

export const monitoringRouter = router({
  listColdChain: monitoringProcedure.query(async ({ ctx }) => {
    const db=await getDb();
    if(!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE",message:"قاعدة البيانات غير متاحة"});
    const result=await db.execute(sql`
      SELECT c.id,c.shipment_id,s.trackingnumber AS tracking_number,s.origin,s.destination,
             c.min_temperature_c,c.max_temperature_c,c.monitoring_required,c.sensor_reference,c.profile_status,c.updated_at
      FROM cold_chain_profiles c
      JOIN shipments s ON s.id=c.shipment_id AND s.tenant_id=c.tenant_id
      WHERE c.tenant_id=${ctx.tenantId}
      ORDER BY c.updated_at DESC
      LIMIT 200
    `);
    return result.rows;
  }),
});
