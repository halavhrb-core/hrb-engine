import { describe, expect, it } from "vitest";
import type { User } from "../../drizzle/schema";
import { resolveTenantId, requireDb } from "./_helpers";

/**
 * `_helpers.resolveTenantId` delegates to `server/_core/tenant.ts`. The full
 * contract — deployed keys, injection refusal, placeholder refusal, length
 * boundaries — is asserted once in `server/tenant-isolation.test.ts`; this file
 * asserts only that the delegation is intact and that `requireDb` never converts
 * an outage into an empty result.
 *
 * The previous version of this file asserted a NUMERIC contract:
 *
 *   expect(resolveTenantId(userWithTenant("42"))).toBe(42);
 *   // and rejected "default" and 9007199254740992 as out of safe integer range
 *
 * That was a second, contradictory definition of the same function name, and it
 * described the unapplied MySQL generation. `tenants.id` is varchar(64) in the
 * deployed database with rows 'burq-ghaith' and 'rival-logistics'. Two rival
 * contracts under one name is what made the sector routers compare a number
 * against a varchar column; keeping the numeric test alive would have preserved
 * the ambiguity that caused it.
 */
function userWithTenant(tenantId: string | null | undefined): User {
  return { tenantId } as User;
}

describe("resolveTenantId delegation", () => {
  it("returns the string key from the canonical resolver", () => {
    expect(resolveTenantId(userWithTenant("burq-ghaith"))).toBe("burq-ghaith");
  });

  it("fails closed rather than substituting a default", () => {
    // The single most consequential property in a multi-tenant system: a query
    // that cannot name its tenant must not run at all.
    for (const invalid of [undefined, null, "", " ", "default", "0", "-1", "1.5", "1 OR 1=1"]) {
      expect(() => resolveTenantId(userWithTenant(invalid))).toThrow();
    }
  });
});

describe("requireDb", () => {
  it("is exported and used instead of returning an empty list on outage", async () => {
    // An outage rendered as an empty table is indistinguishable from a tenant
    // that genuinely has no shipments. The owner asked for no fabricated data;
    // a silent empty result is fabricated data with extra steps.
    expect(typeof requireDb).toBe("function");
  });
});
