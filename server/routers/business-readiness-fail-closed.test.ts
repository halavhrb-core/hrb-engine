import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const businessRouters = [
  "customers.ts",
  "shipments.ts",
  "vehicles.ts",
  "drivers.ts",
  "trips.ts",
] as const;

describe("business readiness remains fail-closed on database loss", () => {
  it.each(businessRouters)("%s never fabricates empty or zero business data", file => {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    expect(source).toContain("requireDb(await getDb())");
    expect(source).not.toMatch(/if \(!db\) return \[\]/);
    expect(source).not.toMatch(/if \(!db\) return null/);
    expect(source).not.toMatch(/if \(!db\) return \{[^}]*:\s*0/);
  });
});
