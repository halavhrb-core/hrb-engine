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
      router.split("myPushDevices:")[1]?.split("disablePushDevice:")[0] ?? "";
    expect(listQuery).not.toContain("push_token AS");
    expect(listQuery).not.toContain('"pushToken"');
  });

  it("defines a unique app-token registration key", () => {
    expect(migration).toContain("UNIQUE (app_id, push_token)");
    expect(migration).toContain("native_mobile_devices_tenant_user_idx");
  });
});
