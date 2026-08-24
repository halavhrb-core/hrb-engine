import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { requireTenantStorageKey } from "./storagePresign";

describe("tenant-scoped object storage", () => {
  it("accepts only keys rooted in the authenticated tenant", () => {
    expect(
      requireTenantStorageKey(
        "tenant-a",
        "tenants/tenant-a/files/evidence.pdf",
      ),
    ).toBe("tenants/tenant-a/files/evidence.pdf");

    for (const key of [
      "tenants/tenant-b/files/evidence.pdf",
      "tenants/tenant-a/../tenant-b/evidence.pdf",
      "/tenants/tenant-b/files/evidence.pdf",
    ]) {
      expect(() => requireTenantStorageKey("tenant-a", key)).toThrow(
        "FORBIDDEN_STORAGE_KEY",
      );
    }
  });

  it("keeps upload, download, and delete behind admitted tenant procedures", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "server/routers/storagePresign.ts"),
      "utf8",
    );
    expect(source).toContain("put: admittedTenantProcedure");
    expect(source).toContain("get: admittedTenantProcedure");
    expect(source).toContain("remove: admittedTenantProcedure");
    expect(source).not.toContain("publicProcedure");
  });
});
