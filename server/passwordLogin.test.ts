import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hashPassword, verifyPassword, MIN_PASSWORD_LENGTH } from "./_core/passwordCredential";

/**
 * The live platform offers Microsoft as its only sign-in method, so a rejected
 * Entra secret locks the owner out entirely. These tests defend the first-party
 * credential that removes that single point of failure, and they defend the
 * properties that make it safe to have at all.
 */

const repoRoot = join(__dirname, "..");
const credentialSource = readFileSync(join(repoRoot, "server/_core/passwordCredential.ts"), "utf8");
const routeSource = readFileSync(join(repoRoot, "server/_core/passwordLoginRoutes.ts"), "utf8");
const serverSource = readFileSync(join(repoRoot, "server/_core/index.ts"), "utf8");
const migrationSource = readFileSync(join(repoRoot, "drizzle/0010_owner_password_credential.sql"), "utf8");

describe("password hashing", () => {
  it("produces an argon2id verifier, not a reversible or plain value", async () => {
    const encoded = await hashPassword("a-sufficiently-long-owner-secret");
    expect(encoded.startsWith("$argon2id$")).toBe(true);
    // The plaintext must not be recoverable from, or present in, the stored value.
    expect(encoded).not.toContain("a-sufficiently-long-owner-secret");
  });

  it("salts each hash so identical passwords do not share a verifier", async () => {
    const first = await hashPassword("identical-password-value");
    const second = await hashPassword("identical-password-value");
    expect(first).not.toBe(second);
    // Both must still verify: a per-hash salt, not a per-process one.
    expect(await verifyPassword(first, "identical-password-value")).toBe(true);
    expect(await verifyPassword(second, "identical-password-value")).toBe(true);
  });

  it("accepts the correct password and rejects a near miss", async () => {
    const encoded = await hashPassword("owner-secret-value-2026");
    expect(await verifyPassword(encoded, "owner-secret-value-2026")).toBe(true);
    expect(await verifyPassword(encoded, "owner-secret-value-2025")).toBe(false);
    expect(await verifyPassword(encoded, "")).toBe(false);
  });

  it("refuses to store a password short enough to be guessed offline", async () => {
    await expect(hashPassword("short")).rejects.toThrow(/at least/i);
    expect(MIN_PASSWORD_LENGTH).toBeGreaterThanOrEqual(12);
  });

  it("treats a malformed stored hash as a failed verification, never an exception", async () => {
    // A thrown error would surface as a 500 and distinguish a corrupt row from a
    // wrong password, which is a disclosure the login path must not make.
    expect(await verifyPassword("not-a-hash", "anything")).toBe(false);
    expect(await verifyPassword("", "anything")).toBe(false);
    expect(await verifyPassword("$2b$10$abcdefghijklmnopqrstuv", "anything")).toBe(false);
  });
});

describe("login path safety properties", () => {
  it("answers a missing account and a wrong password identically", () => {
    // Distinguishing them turns the login form into an account-enumeration
    // oracle, so both branches must fall through to the same response.
    const invalidBranch = routeSource.match(/case "no_password_set":\s*case "invalid_credentials":/);
    expect(invalidBranch).not.toBeNull();
    expect(routeSource).toContain('res.status(401).json({ error: "INVALID_CREDENTIALS" })');
  });

  it("spends comparable work when no account matches", () => {
    // Without this, unknown addresses answer measurably faster than known ones
    // and the timing alone reveals who has an account.
    expect(credentialSource).toContain("absorbTimingForMissingAccount");
    const missingAccountReturn = credentialSource.match(
      /if \(!row\) \{\s*await absorbTimingForMissingAccount\(\);/,
    );
    expect(missingAccountReturn).not.toBeNull();
  });

  it("refuses to verify a password while an account is locked", () => {
    // Verifying during lockout lets an attacker keep testing candidates and read
    // the answer from the response timing.
    const lockedBeforeVerify = credentialSource.indexOf('return { status: "locked"');
    const verifyCall = credentialSource.indexOf("await verifyPassword(row.password_hash");
    expect(lockedBeforeVerify).toBeGreaterThan(0);
    expect(verifyCall).toBeGreaterThan(lockedBeforeVerify);
  });

  it("keeps lockout state in PostgreSQL, not in process memory", () => {
    // An in-memory counter resets on restart and is not shared across instances,
    // handing an attacker a fresh budget for free.
    expect(migrationSource).toContain("failed_attempts");
    expect(migrationSource).toContain("locked_until");
    expect(credentialSource).toContain("UPDATE user_password_credentials");
  });

  it("clears the failure counter on a successful sign-in", () => {
    // Otherwise a legitimate owner stays locked out by an attacker's earlier
    // failures even after proving the correct password.
    expect(credentialSource).toMatch(/failed_attempts\s*=\s*0/);
    expect(credentialSource).toMatch(/locked_until\s*=\s*NULL/);
  });

  it("does not authenticate an inactive account", () => {
    // Disabled subscribers must not receive a session even when an old
    // password verifier still exists for the account.
    expect(credentialSource).toMatch(/lower\(u\.email\)\s*=\s*\$\{normalisedEmail\}[\s\S]*u\.status\s*=\s*'active'/);
  });
});

describe("session and mounting", () => {
  it("mints the same session token the Microsoft callback mints", () => {
    // A second session format would mean two things to audit, two things to
    // revoke, and a real chance one of them stops honouring logout.
    expect(routeSource).toContain("sdk.createSessionToken");
    expect(routeSource).toContain("COOKIE_NAME");
    expect(routeSource).toContain("getSessionCookieOptions");
  });

  it("is actually mounted on the server, not merely written", () => {
    expect(serverSource).toContain("registerPasswordLoginRoutes");
    const importIndex = serverSource.indexOf('from "./passwordLoginRoutes"');
    const callIndex = serverSource.indexOf("registerPasswordLoginRoutes(app)");
    expect(importIndex).toBeGreaterThan(0);
    expect(callIndex).toBeGreaterThan(importIndex);
  });

  it("does not weaken or remove the Microsoft route", () => {
    // The goal is to remove Microsoft as a hard dependency for access, not to
    // replace organisational sign-in.
    expect(serverSource).toContain("registerMicrosoftOAuthRoutes(app)");
  });

  it("throttles by source address as well as by account", () => {
    // Per-account lockout alone still lets one source spray many accounts,
    // because each account carries its own independent budget.
    expect(routeSource).toContain("throttleByIp");
    expect(routeSource).toContain("TOO_MANY_ATTEMPTS");
  });
});

describe("storage shape", () => {
  it("stores only a verifier, with no password column on users", () => {
    expect(migrationSource).toContain("password_hash text NOT NULL");
    expect(migrationSource).not.toMatch(/ALTER TABLE users[\s\S]*password/i);
    expect(migrationSource).not.toMatch(/password_plain|password_encrypted/i);
  });

  it("rejects a non-argon2id hash at the database level", () => {
    // Application code can regress; the constraint cannot be bypassed by a
    // future writer that forgets which algorithm was agreed.
    expect(migrationSource).toContain("user_password_credentials_hash_is_argon2id");
    expect(migrationSource).toContain("LIKE '$argon2id$%'");
  });

  it("removes the credential when the user is removed", () => {
    // Revocation must be a single action, and an orphaned verifier is a
    // credential nobody is watching.
    expect(migrationSource).toContain("REFERENCES users(id) ON DELETE CASCADE");
  });

  it("indexes the lookup the login path performs", () => {
    // Sign-in resolves an account by lower(email); a sequential scan there is an
    // availability problem under credential-stuffing load.
    expect(migrationSource).toContain("users_lower_email_idx");
    expect(migrationSource).toContain("lower(email)");
  });
});
