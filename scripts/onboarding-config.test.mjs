import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readOnboardingConfig } from "../server/onboarding/config.ts";

const env = () => ({
  HRB_ONBOARDING_ENV: "isolated_preview",
  ONBOARDING_DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1/hrb_onboarding_test",
  ONBOARDING_SESSION_SECRET: "synthetic-onboarding-session-only-123456",
  JWT_SECRET: "synthetic-platform-session-only-987654321",
});

test("uses the actual listener port for the default browser origin", () => {
  const config = readOnboardingConfig({ ...env(), PORT: "3417" });
  assert.equal(config.port, 3417);
  assert.equal(config.publicOrigin, "http://127.0.0.1:3417");
});

test("honors an explicitly approved HTTPS preview origin", () => {
  assert.equal(readOnboardingConfig({ ...env(), ONBOARDING_PUBLIC_ORIGIN: "https://preview.example.test/" }).publicOrigin, "https://preview.example.test");
});

test("never falls back to a production DATABASE_URL", () => {
  assert.throws(() => readOnboardingConfig({ ...env(), ONBOARDING_DATABASE_URL: undefined, DATABASE_URL: "postgresql://prod.invalid/hrb" }), /DEDICATED_ONBOARDING_PREVIEW_CONFIGURATION_REQUIRED/);
  assert.throws(() => readOnboardingConfig({ ...env(), HRB_ONBOARDING_ENV: "production" }), /DEDICATED_ONBOARDING_PREVIEW_CONFIGURATION_REQUIRED/);
});

test("rejects wrong database engine, name and malformed connection strings without echoing secrets", () => {
  for (const connection of ["mysql://synthetic@localhost/test", "postgresql://synthetic@localhost/hrb", "not-a-url-secret"]) {
    assert.throws(() => readOnboardingConfig({ ...env(), ONBOARDING_DATABASE_URL: connection }), { message: "DEDICATED_ONBOARDING_DATABASE_REQUIRED" });
  }
});

test("rejects credential-bearing, remote plaintext and non-origin public URLs", () => {
  for (const origin of ["http://preview.example.test", "https://user:secret@preview.example.test", "https://preview.example.test/app", "https://preview.example.test/?query=1", "https://preview.example.test/#fragment", "javascript:alert(1)", "bad-url"]) {
    assert.throws(() => readOnboardingConfig({ ...env(), ONBOARDING_PUBLIC_ORIGIN: origin }), { message: "INVALID_ONBOARDING_PUBLIC_ORIGIN" });
  }
});

test("rejects invalid ports", () => {
  for (const port of ["0", "65536", "-1", "1.5", "oops"]) {
    assert.throws(() => readOnboardingConfig({ ...env(), PORT: port }), /INVALID_PORT/);
  }
});

test("requires a dedicated onboarding secret and rejects platform-key reuse", () => {
  assert.throws(
    () => readOnboardingConfig({ ...env(), ONBOARDING_SESSION_SECRET: undefined }),
    { message: "DEDICATED_ONBOARDING_SESSION_SECRET_REQUIRED" },
  );
  assert.throws(
    () => readOnboardingConfig({ ...env(), ONBOARDING_SESSION_SECRET: "short" }),
    { message: "DEDICATED_ONBOARDING_SESSION_SECRET_REQUIRED" },
  );
  const shared = env().JWT_SECRET;
  assert.throws(
    () => readOnboardingConfig({ ...env(), ONBOARDING_SESSION_SECRET: shared }),
    { message: "ONBOARDING_SESSION_SECRET_REUSE_DENIED" },
  );
});

test("validation leaves caller configuration unchanged", () => {
  const input = Object.freeze({ ...env(), DATABASE_URL: "untouched" });
  const config = readOnboardingConfig(input);
  assert.equal(config.databaseUrl, input.ONBOARDING_DATABASE_URL);
  assert.equal(config.sessionSecret, input.ONBOARDING_SESSION_SECRET);
  assert.equal(input.DATABASE_URL, "untouched");
  assert.notEqual(input.JWT_SECRET, input.ONBOARDING_SESSION_SECRET);
});

test("wires the dedicated signer before importing canonical application modules", async () => {
  for (const file of ["../server/onboarding/start.ts", "../server/onboarding/dev.ts"]) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    assert.match(source, /sessionSecret\s*}\s*=\s*readOnboardingConfig/);
    const signerAssignment = source.indexOf("process.env.JWT_SECRET = sessionSecret");
    const appImport = source.indexOf('await import("./app")');
    assert.ok(signerAssignment >= 0 && appImport > signerAssignment, `${file}: signing secret must be set before app import`);
  }
});
