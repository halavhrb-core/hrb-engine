import { readFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const router = readFileSync(
  new URL("./routers/nativeMobile.ts", import.meta.url),
  "utf8"
);
const migration = readFileSync(
  new URL("../drizzle/0066_native_mobile_devices.sql", import.meta.url),
  "utf8"
);

describe("native mobile device contract", () => {
  it("keeps device registration tenant and user scoped", () => {
    expect(router).toContain("tenantProcedure");
    expect(router).toContain("tenant_id = ${ctx.tenantId}");
    expect(router).toContain("user_id = ${ctx.user.id}");
    expect(router).not.toContain("publicProcedure");
  });

  it("never returns the push token from device queries", () => {
    const listQuery =
      router.split("myPushDevices:")[1]?.split("pushReadiness:")[0] ?? "";
    expect(listQuery).not.toContain("push_token AS");
    expect(listQuery).not.toContain('"pushToken"');
  });

  it("sends test pushes only to the authenticated tenant and user", () => {
    const testPush =
      router.split("sendTestPush:")[1]?.split("disablePushDevice:")[0] ?? "";
    expect(testPush).toContain("tenantProcedure");
    expect(testPush).toContain("tenant_id = ${ctx.tenantId}");
    expect(testPush).toContain("user_id = ${ctx.user.id}");
    expect(testPush).toContain("LIMIT 5");
    expect(testPush).toContain("PUSH_TEST_RATE_LIMITED");
    expect(testPush).toContain("hrb://app/settings");
  });

  it("does not return a device token from test delivery", () => {
    const testPush =
      router.split("sendTestPush:")[1]?.split("disablePushDevice:")[0] ?? "";
    const returnBlock = testPush.split("return {").at(-1) ?? "";
    expect(returnBlock).not.toContain("pushToken");
    expect(returnBlock).not.toContain("push_token");
  });

  it("defines a unique app-token registration key", () => {
    expect(migration).toContain("UNIQUE (app_id, push_token)");
    expect(migration).toContain("native_mobile_devices_tenant_user_idx");
  });
});
