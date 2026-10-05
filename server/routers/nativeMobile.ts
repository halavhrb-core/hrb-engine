import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "../db";
import {
  getApnsReadiness,
  isPermanentApnsTokenFailure,
  sendApnsAlert,
} from "../native/apns";
import { router, tenantProcedure } from "../_core/trpc";

const IOS_APP_ID = "com.halavhrb.hrb";
const TEST_PUSH_COOLDOWN_MS = 30_000;
const testPushLastSent = new Map<string, number>();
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

  pushReadiness: tenantProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT COUNT(*)::int AS count
      FROM native_mobile_devices
      WHERE tenant_id = ${ctx.tenantId}
        AND user_id = ${ctx.user.id}
        AND enabled = true
    `);
    const enabledDevices = Number(
      (result.rows[0] as { count?: unknown } | undefined)?.count ?? 0
    );
    const apns = getApnsReadiness();
    return {
      apnsConfigured: apns.ready,
      environment: apns.environment,
      bundleId: apns.bundleId,
      enabledDevices,
      deliveryReady: apns.ready && enabledDevices > 0,
      missingConfiguration: apns.missing,
      invalidConfiguration: apns.invalid,
    };
  }),

  sendTestPush: tenantProcedure.mutation(async ({ ctx }) => {
    const db = await requireDb();
    const apns = getApnsReadiness();
    if (!apns.ready) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "APNS_NOT_READY",
      });
    }

    const throttleKey = `${ctx.tenantId}:${ctx.user.id}`;
    const now = Date.now();
    const lastSent = testPushLastSent.get(throttleKey) ?? 0;
    if (now - lastSent < TEST_PUSH_COOLDOWN_MS) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "PUSH_TEST_RATE_LIMITED",
      });
    }
    if (testPushLastSent.size > 5_000) {
      for (const [key, sentAt] of testPushLastSent) {
        if (now - sentAt > TEST_PUSH_COOLDOWN_MS * 10) testPushLastSent.delete(key);
      }
    }

    const result = await db.execute(sql`
      SELECT id, push_token AS "pushToken"
      FROM native_mobile_devices
      WHERE tenant_id = ${ctx.tenantId}
        AND user_id = ${ctx.user.id}
        AND enabled = true
      ORDER BY last_seen_at DESC
      LIMIT 5
    `);
    const devices = result.rows as Array<{ id: unknown; pushToken: unknown }>;
    if (!devices.length) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "NO_ACTIVE_IOS_DEVICE",
      });
    }
    testPushLastSent.set(throttleKey, now);

    let sent = 0;
    let failed = 0;
    let disabled = 0;

    for (const device of devices) {
      const id = Number(device.id);
      const token =
        typeof device.pushToken === "string" ? device.pushToken : "";
      if (!Number.isFinite(id) || !token) {
        failed += 1;
        continue;
      }

      try {
        const delivery = await sendApnsAlert({
          token,
          title: "HRB",
          body: "تم ربط إشعارات iPhone بنجاح.",
          url: "hrb://app/settings",
        });
        if (delivery.ok) {
          sent += 1;
          continue;
        }

        failed += 1;
        if (isPermanentApnsTokenFailure(delivery)) {
          await db.execute(sql`
            UPDATE native_mobile_devices
            SET enabled = false, updated_at = NOW()
            WHERE id = ${id}
              AND tenant_id = ${ctx.tenantId}
              AND user_id = ${ctx.user.id}
          `);
          disabled += 1;
        }
      } catch {
        failed += 1;
      }
    }

    return {
      attempted: devices.length,
      sent,
      failed,
      disabled,
    };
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
