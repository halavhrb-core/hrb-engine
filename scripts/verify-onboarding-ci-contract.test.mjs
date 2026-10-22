import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const verifier = fileURLToPath(new URL("./verify-onboarding-ci-contract.mjs", import.meta.url));

function validWorkflow() {
  return `on:
  push:
    branches:
      - audit/phase1-prefill-idempotency-20261018
  pull_request:
    branches:
      - work/phase1-onboarding-20261018
jobs:
  workflow-definitions:
    steps:
      - run: node --test scripts/run-onboarding-acceptance.test.mjs
      - run: node --test scripts/verify-onboarding-acceptance-receipt.test.mjs
  onboarding-acceptance:
    services:
      postgres:
        image: postgres:16
    env:
      DATABASE_URL: postgresql://hrb:hrb_ci@127.0.0.1:5432/hrb_test
      ONBOARDING_DATABASE_URL: postgresql://hrb:hrb_ci@127.0.0.1:5432/hrb_test
      HRB_ONBOARDING_ENV: isolated_preview
      JWT_SECRET: ci-only-synthetic-platform-session-secret-32-chars
      ONBOARDING_SESSION_SECRET: ci-only-synthetic-onboarding-session-secret-32-chars
    steps:
      - run: ./scripts/provision-test-database.sh
      - run: pnpm accept:onboarding
      - if: always()
        run: node scripts/verify-onboarding-acceptance-receipt.mjs artifacts/onboarding-acceptance-result.json "$GITHUB_SHA"
      - uses: actions/upload-artifact@v4
        with:
          path: |
            artifacts/onboarding-acceptance-result.json
            dist-onboarding/acceptance-manifest.json
            dist-onboarding/client-inputs.json
            dist-onboarding/client-packages.json
            dist-onboarding/server-inputs.json
`;
}

function verify(source) {
  const directory = mkdtempSync(path.join(tmpdir(), "hrb-onboarding-ci-"));
  const workflow = path.join(directory, "workflow.yml");
  writeFileSync(workflow, source);
  try {
    const result = spawnSync(process.execPath, [verifier, workflow], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(result.stderr || result.stdout || "VERIFIER_FAILED");
    return result.stdout;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("accepts the isolated PostgreSQL onboarding gate", () => {
  assert.match(verify(validWorkflow()), /ONBOARDING_CI_CONTRACT=PASS/);
});

for (const [name, mutation, expected] of [
  ["missing base trigger", source => source.replace("      - work/phase1-onboarding-20261018\n", ""), "ONBOARDING_PR_BASE_TRIGGER_MISSING"],
  ["missing audit push trigger", source => source.replace("      - audit/phase1-prefill-idempotency-20261018\n", ""), "ONBOARDING_AUDIT_PUSH_TRIGGER_MISSING"],
  ["missing PostgreSQL service", source => source.replace("image: postgres:16", "image: redis:7"), "ONBOARDING_POSTGRES_SERVICE_MISSING"],
  ["missing dedicated database URL", source => source.replace("      ONBOARDING_DATABASE_URL: postgresql://hrb:hrb_ci@127.0.0.1:5432/hrb_test\n", ""), "ONBOARDING_DEDICATED_DATABASE_URL_MISSING"],
  ["missing runner contract test", source => source.replace("      - run: node --test scripts/run-onboarding-acceptance.test.mjs\n", ""), "ONBOARDING_ACCEPTANCE_RUNNER_TEST_MISSING"],
  ["missing receipt verifier test", source => source.replace("      - run: node --test scripts/verify-onboarding-acceptance-receipt.test.mjs\n", ""), "ONBOARDING_ACCEPTANCE_RECEIPT_TEST_MISSING"],
  ["missing acceptance runner", source => source.replace("      - run: pnpm accept:onboarding\n", ""), "ONBOARDING_ACCEPTANCE_RUNNER_MISSING"],
  ["missing receipt verifier", source => source.replace("      - if: always()\n        run: node scripts/verify-onboarding-acceptance-receipt.mjs artifacts/onboarding-acceptance-result.json \"$GITHUB_SHA\"\n", ""), "ONBOARDING_ACCEPTANCE_RECEIPT_VERIFIER_MISSING"],
  ["receipt verifier not always", source => source.replace("      - if: always()\n        run: node scripts/verify-onboarding-acceptance-receipt.mjs", "      - run: node scripts/verify-onboarding-acceptance-receipt.mjs"), "ONBOARDING_ACCEPTANCE_RECEIPT_VERIFIER_NOT_ALWAYS"],
  ["missing acceptance receipt", source => source.replace("            artifacts/onboarding-acceptance-result.json\n", ""), "ONBOARDING_ACCEPTANCE_RECEIPT_MISSING"],
  ["missing client package receipt", source => source.replace("            dist-onboarding/client-packages.json\n", ""), "ONBOARDING_CLIENT_PACKAGE_RECEIPT_MISSING"],
  ["missing platform session secret", source => source.replace("      JWT_SECRET: ci-only-synthetic-platform-session-secret-32-chars\n", ""), "ONBOARDING_PLATFORM_SESSION_SECRET_MISSING"],
  ["missing onboarding session secret", source => source.replace("      ONBOARDING_SESSION_SECRET: ci-only-synthetic-onboarding-session-secret-32-chars\n", ""), "ONBOARDING_DEDICATED_SESSION_SECRET_MISSING"],
  ["shared platform and onboarding session secret", source => source.replace("ci-only-synthetic-onboarding-session-secret-32-chars", "ci-only-synthetic-platform-session-secret-32-chars"), "ONBOARDING_SESSION_SECRET_REUSE_DENIED"],
  ["short onboarding session secret", source => source.replace("ci-only-synthetic-onboarding-session-secret-32-chars", "short"), "ONBOARDING_SESSION_SECRET_TOO_SHORT"],
  ["non-synthetic static session secret", source => source.replace("ci-only-synthetic-onboarding-session-secret-32-chars", "long-non-synthetic-session-secret-value-123456"), "ONBOARDING_GATE_STATIC_SECRET_MUST_BE_SYNTHETIC"],
  ["wrong command order", source => source.replace("      - run: ./scripts/provision-test-database.sh\n      - run: pnpm accept:onboarding", "      - run: pnpm accept:onboarding\n      - run: ./scripts/provision-test-database.sh"), "ONBOARDING_GATE_ORDER_INVALID"],
  ["secret-bearing gate", source => source.replace("      - run: pnpm accept:onboarding", "      - env:\n          TOKEN: ${{ secrets.HRB_TOKEN }}\n        run: pnpm accept:onboarding"), "ONBOARDING_GATE_MUST_NOT_USE_SECRETS"],
  ["external command", source => source.replace("      - run: pnpm accept:onboarding", "      - run: curl https://example.invalid\n      - run: pnpm accept:onboarding"), "ONBOARDING_GATE_HAS_EXTERNAL_OR_DEPLOY_STEP"],
]) {
  test(`rejects ${name}`, () => {
    assert.throws(() => verify(mutation(validWorkflow())), new RegExp(expected));
  });
}
