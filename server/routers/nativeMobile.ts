import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "../db";
import { router, tenantProcedure } from "../_core/trpc";

const IOS_APP_ID = "com.halavhrb.hrb";
const pushToken = z
  .string()
  .trim()
  .min(32)
  .max(4096)
  .regex(/^[A-Za-z0-9._~:/+=-]+$/);

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "DATABASE_UNAVAILABLE",
    });
  }
  return db;
}

export const nativeMobileRouter = router({
  registerPushDevice: tenantProcedure
    .input(
      z.object({
        platform: z.literal("ios"),
        appId: z.literal(IOS_APP_ID),
        token: pushToken,
        appVersion: z.string().trim().max(64).optional(),
        buildNumber: z.string().trim().max(64).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        INSERT INTO native_mobile_devices
          (tenant_id, user_id, platform, app_id, push_token, app_version, build_number, enabled, last_seen_at, updated_at)
        VALUES
          (${ctx.tenantId}, ${ctx.user.id}, ${input.platform}, ${input.appId}, ${input.token},
           ${input.appVersion ?? null}, ${input.buildNumber ?? null}, true, NOW(), NOW())
        ON CONFLICT (app_id, push_token) DO UPDATE SET
          tenant_id = EXCLUDED.tenant_id,
          user_id = EXCLUDED.user_id,
          platform = EXCLUDED.platform,
          app_version = EXCLUDED.app_version,
          build_number = EXCLUDED.build_number,
          enabled = true,
          last_seen_at = NOW(),
          updated_at = NOW()
        RETURNING id
      `);
      const row = result.rows[0] as { id?: unknown } | undefined;
      return {
        registered: true as const,
        deviceId: Number(row?.id ?? 0),
        platform: input.platform,
        appId: input.appId,
      };
    }),

  myPushDevices: tenantProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT id, platform, app_id AS "appId", app_version AS "appVersion",
             build_number AS "buildNumber", enabled, last_seen_at AS "lastSeenAt",
             created_at AS "createdAt"
      FROM native_mobile_devices
      WHERE tenant_id = ${ctx.tenantId}
        AND user_id = ${ctx.user.id}
      ORDER BY last_seen_at DESC
      LIMIT 20
    `);
    return result.rows;
  }),

  disablePushDevice: tenantProcedure
    .input(z.object({ deviceId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await db.execute(sql`
        UPDATE native_mobile_devices
        SET enabled = false, updated_at = NOW()
        WHERE id = ${input.deviceId}
          AND tenant_id = ${ctx.tenantId}
          AND user_id = ${ctx.user.id}
      `);
      return { disabled: true as const };
    }),
});
