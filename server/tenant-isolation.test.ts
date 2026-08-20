import { describe, expect, it } from "vitest";
import type { User } from "../drizzle/schema";
import { resolveTenantId } from "./routers/_helpers";

/**
 * Tenant isolation — the string contract.
 *
 * The previous version of this file asserted a NUMERIC tenant contract:
 *
 *   expect(resolveTenantId(userWithTenant("default"))).toBe(1);
 *   expect(resolveTenantId(userWithTenant("42"))).toBe(42);
 *   expect(() => resolveTenantId(userWithTenant("BURQ"))).toThrow();
 *
 * The deployed database settles it: `tenants.id` is varchar(64) holding
 * 'burq-ghaith' and 'rival-logistics', and `tenant_id` on 40+ scoped tables is
 * varchar(64) to match. Numeric tenant ids belong to the unapplied MySQL
 * generation and have no counterpart in the live schema.
 *
 * Making the old test pass would therefore have required resolveTenantId to
 * REJECT 'burq-ghaith' — disabling the platform's only real tenant. The green
 * test would have certified a broken product. A test named "tenant isolation"
 * that enforces a contract the database does not have is more dangerous than a
 * failing one, because its passing is read as proof.
 *
 * Assertions are written against `server/_core/tenant.ts`, the canonical
 * resolver that `_helpers.ts` delegates to.
 */
function userWithTenant(tenantId: string | null): User {
  return { tenantId } as User;
}

describe("tenant isolation helper — string contract", () => {
  it("accepts the deployed tenant keys verbatim", () => {
    expect(resolveTenantId(userWithTenant("burq-ghaith"))).toBe("burq-ghaith");
    expect(resolveTenantId(userWithTenant("rival-logistics"))).toBe(
      "rival-logistics",
    );
  });

  it("trims surrounding whitespace without altering the key", () => {
    expect(resolveTenantId(userWithTenant("  burq-ghaith  "))).toBe(
      "burq-ghaith",
    );
  });

  it("fails closed when tenant identity is absent", () => {
    // There is no implicit tenant. A request that cannot name its organisation
    // must be refused, not served against a fallback: a fallback is how one
    // tenant's data reaches another.
    for (const absent of [null, "", "   "]) {
      expect(() => resolveTenantId(userWithTenant(absent))).toThrow();
    }
  });

  it("refuses an unauthenticated caller outright", () => {
    expect(() => resolveTenantId(null)).toThrow();
  });

  it("refuses the legacy placeholders 'default' and '1'", () => {
    // 'default' exists as a row and the owner account currently carries it. It
    // is deliberately refused for business queries: it is a bootstrap artefact,
    // not an organisation, and treating it as one would let records accumulate
    // under a key belonging to no customer.
    expect(() => resolveTenantId(userWithTenant("default"))).toThrow();
    expect(() => resolveTenantId(userWithTenant("DEFAULT"))).toThrow();
    expect(() => resolveTenantId(userWithTenant("1"))).toThrow();
  });

  it("refuses injection attempts in the tenant reference", () => {
    // The tenant key reaches a WHERE clause. Even with bound parameters
    // everywhere, the resolver is the right place to refuse a value that could
    // only have been supplied in an attempt to escape one.
    const hostile = [
      "1 OR 1=1",
      "burq-ghaith' OR '1'='1",
      "burq-ghaith; DROP TABLE shipments",
      "burq-ghaith UNION SELECT * FROM users",
      "../../etc/passwd",
      "burq ghaith", // interior whitespace cannot be part of a key
      "%27",
      "*",
    ];
    for (const value of hostile) {
      expect(() => resolveTenantId(userWithTenant(value))).toThrow();
    }
  });

  it("trims a trailing newline rather than refusing a legitimate key", () => {
    // I first listed "burq-ghaith\n" as an injection attempt. It is not one.
    // A trailing newline is paste residue from an editor or an HTTP header, and
    // after trimming the value is exactly the real tenant key — nothing leaks
    // and no other tenant becomes reachable. Refusing it would lock a
    // legitimate caller out over an invisible character. Interior whitespace is
    // a different matter and is refused above: it cannot occur in a real key.
    expect(resolveTenantId(userWithTenant("burq-ghaith\n"))).toBe(
      "burq-ghaith",
    );
    expect(resolveTenantId(userWithTenant("\tburq-ghaith\r\n"))).toBe(
      "burq-ghaith",
    );
  });

  it("refuses keys outside the permitted shape and length", () => {
    expect(() => resolveTenantId(userWithTenant("ab"))).toThrow(); // too short
    expect(() => resolveTenantId(userWithTenant("-leading"))).toThrow();
    expect(() => resolveTenantId(userWithTenant("_leading"))).toThrow();
    expect(() => resolveTenantId(userWithTenant("a".repeat(65)))).toThrow();
  });

  it("accepts a 64-character key at the column boundary", () => {
    // varchar(64): the last accepted length must be exercised, because an
    // off-by-one here silently locks out a legitimately provisioned tenant.
    const atLimit = "a".repeat(64);
    expect(resolveTenantId(userWithTenant(atLimit))).toBe(atLimit);
  });
});
