import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const authRouterSource = readFileSync(resolve(here, "router.ts"), "utf8");
const contextSource = readFileSync(resolve(here, "../_core/context.ts"), "utf8");

/**
 * Strips comment lines so the assertions below test what the server *executes*.
 * The removed code is described in prose above each deletion so it is never
 * silently reintroduced, and that prose must not itself fail the test.
 */
function executableOnly(source: string): string {
  return source
    .split("\n")
    .filter(line => {
      const trimmed = line.trimStart();
      return !trimmed.startsWith("//") && !trimmed.startsWith("*") && !trimmed.startsWith("/*");
    })
    .join("\n");
}

const authRouterCode = executableOnly(authRouterSource);
const contextCode = executableOnly(contextSource);

/**
 * Two defects together formed a complete authentication bypass in the canonical
 * branch: server/auth/router.ts issued an unsigned base64 token for three
 * hardcoded accounts, and server/_core/context.ts accepted any base64 payload as
 * a verified identity (the cookie branch hardcoding role "admin").
 *
 * These are source-level assertions on purpose. The defect was never a wrong
 * return value that a behavioural test would catch — it was the *presence* of a
 * credential map and a decode-and-trust branch. Asserting on behaviour alone
 * would pass again the moment someone reintroduced the shortcut behind a flag,
 * which is precisely how it survived this long.
 */
describe("authentication cannot be bypassed", () => {
  it("ships no hardcoded credential map in the login route", () => {
    expect(authRouterCode).not.toContain("DEMO_USERS");
    for (const password of ["admin123", "demo2026", "hrb2026"]) {
      expect(authRouterCode).not.toContain(password);
    }
  });

  it("never labels a synthetic account with the production tenant name", () => {
    // A demo account carrying the real client's company name is how a screen
    // showed "برق غيث اللوجستية" while holding no real data.
    expect(authRouterCode).not.toContain('tenantName: "برق غيث اللوجستية"');
  });

  it("grants no wildcard permission set from the login route", () => {
    expect(authRouterCode).not.toContain('permissions: ["*"]');
  });

  it("does not decode a request token as an identity in the request context", () => {
    // Any Buffer.from(..., "base64") reachable from token handling means an
    // unsigned payload is being trusted.
    expect(contextCode).not.toContain("Buffer.from");
    expect(contextCode).not.toContain("base64");
  });

  it("resolves identities only through verified sources", () => {
    expect(contextSource).toContain("sdk.authenticateRequest");
    expect(contextSource).toContain("verifyAccessToken");
    // The stored row is re-read so a disabled account cannot keep acting on a
    // token that was valid when issued.
    expect(contextSource).toContain('stored.status');
  });

  it("derives tenant scope server-side, not from the token payload", () => {
    expect(contextSource).toContain("attachTenantMembership");
  });

  it("hardcodes no user id in the request context", () => {
    // Both bypass branches attached forged identities to `id: 1`.
    expect(contextCode).not.toMatch(/\bid:\s*1\b/);
  });
});
