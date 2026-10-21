import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const defaultWorkflow = fileURLToPath(
  new URL("../.github/workflows/hrb-canonical-ci.yml", import.meta.url),
);
const workflowPath = process.argv[2] ?? defaultWorkflow;
const workflow = readFileSync(workflowPath, "utf8");

function requireText(value, message) {
  if (!workflow.includes(value)) throw new Error(message);
}

requireText(
  "- work/phase1-onboarding-20261018",
  "ONBOARDING_PR_BASE_TRIGGER_MISSING",
);
requireText(
  "- audit/phase1-prefill-idempotency-20261018",
  "ONBOARDING_AUDIT_PUSH_TRIGGER_MISSING",
);

const start = workflow.indexOf("\n  onboarding-acceptance:\n");
if (start < 0) throw new Error("ONBOARDING_ACCEPTANCE_JOB_MISSING");
const remainder = workflow.slice(start + 1);
const nextJob = remainder.slice(2).search(/\n  [a-z][a-z0-9-]*:\n/);
const job = nextJob < 0 ? remainder : remainder.slice(0, nextJob + 2);

for (const [value, message] of [
  ["image: postgres:16", "ONBOARDING_POSTGRES_SERVICE_MISSING"],
  ["DATABASE_URL: postgresql://hrb:hrb_ci@127.0.0.1:5432/hrb_test", "ONBOARDING_LOCAL_DATABASE_URL_MISSING"],
  ["ONBOARDING_DATABASE_URL: postgresql://hrb:hrb_ci@127.0.0.1:5432/hrb_test", "ONBOARDING_DEDICATED_DATABASE_URL_MISSING"],
  ["HRB_ONBOARDING_ENV: isolated_preview", "ONBOARDING_ISOLATED_ENV_MISSING"],
  ["./scripts/provision-test-database.sh", "ONBOARDING_DATABASE_PROVISION_MISSING"],
  ["pnpm test:onboarding-config", "ONBOARDING_CONFIG_SESSION_GATE_MISSING"],
  ["pnpm check:onboarding", "ONBOARDING_TYPECHECK_MISSING"],
  ["pnpm test:onboarding", "ONBOARDING_DATABASE_TEST_MISSING"],
  ["pnpm build:onboarding", "ONBOARDING_SCOPED_BUILD_MISSING"],
]) {
  if (!job.includes(value)) throw new Error(message);
}

function envValue(name) {
  const match = job.match(new RegExp(`^\\s+${name}:\\s*([^\\n#]+)\\s*$`, "m"));
  return match?.[1].trim();
}

const platformSecret = envValue("JWT_SECRET");
const onboardingSecret = envValue("ONBOARDING_SESSION_SECRET");
if (!platformSecret) throw new Error("ONBOARDING_PLATFORM_SESSION_SECRET_MISSING");
if (!onboardingSecret) throw new Error("ONBOARDING_DEDICATED_SESSION_SECRET_MISSING");
if (platformSecret.length < 32 || onboardingSecret.length < 32) {
  throw new Error("ONBOARDING_SESSION_SECRET_TOO_SHORT");
}
if (platformSecret === onboardingSecret) {
  throw new Error("ONBOARDING_SESSION_SECRET_REUSE_DENIED");
}
if (![platformSecret, onboardingSecret].every(value => value.startsWith("ci-only-synthetic-"))) {
  throw new Error("ONBOARDING_GATE_STATIC_SECRET_MUST_BE_SYNTHETIC");
}

const ordered = [
  "./scripts/provision-test-database.sh",
  "pnpm test:onboarding-config",
  "pnpm check:onboarding",
  "pnpm test:onboarding",
  "pnpm build:onboarding",
];
function exactRunIndex(command) {
  const escaped = command.replace(/[.*+?^${}()|[\]\\]/g, "\\let previous = -1;
for (const command of ordered) {
  const index = job.indexOf(command);
  if (index <= previous) throw new Error("ONBOARDING_GATE_ORDER_INVALID");
  previous = index;
}");
  return job.search(new RegExp(`^\\s*run:\\s*${escaped}\\s*import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const defaultWorkflow = fileURLToPath(
  new URL("../.github/workflows/hrb-canonical-ci.yml", import.meta.url),
);
const workflowPath = process.argv[2] ?? defaultWorkflow;
const workflow = readFileSync(workflowPath, "utf8");

function requireText(value, message) {
  if (!workflow.includes(value)) throw new Error(message);
}

requireText(
  "- work/phase1-onboarding-20261018",
  "ONBOARDING_PR_BASE_TRIGGER_MISSING",
);
requireText(
  "- audit/phase1-prefill-idempotency-20261018",
  "ONBOARDING_AUDIT_PUSH_TRIGGER_MISSING",
);

const start = workflow.indexOf("\n  onboarding-acceptance:\n");
if (start < 0) throw new Error("ONBOARDING_ACCEPTANCE_JOB_MISSING");
const remainder = workflow.slice(start + 1);
const nextJob = remainder.slice(2).search(/\n  [a-z][a-z0-9-]*:\n/);
const job = nextJob < 0 ? remainder : remainder.slice(0, nextJob + 2);

for (const [value, message] of [
  ["image: postgres:16", "ONBOARDING_POSTGRES_SERVICE_MISSING"],
  ["DATABASE_URL: postgresql://hrb:hrb_ci@127.0.0.1:5432/hrb_test", "ONBOARDING_LOCAL_DATABASE_URL_MISSING"],
  ["ONBOARDING_DATABASE_URL: postgresql://hrb:hrb_ci@127.0.0.1:5432/hrb_test", "ONBOARDING_DEDICATED_DATABASE_URL_MISSING"],
  ["HRB_ONBOARDING_ENV: isolated_preview", "ONBOARDING_ISOLATED_ENV_MISSING"],
  ["./scripts/provision-test-database.sh", "ONBOARDING_DATABASE_PROVISION_MISSING"],
  ["pnpm test:onboarding-config", "ONBOARDING_CONFIG_SESSION_GATE_MISSING"],
  ["pnpm check:onboarding", "ONBOARDING_TYPECHECK_MISSING"],
  ["pnpm test:onboarding", "ONBOARDING_DATABASE_TEST_MISSING"],
  ["pnpm build:onboarding", "ONBOARDING_SCOPED_BUILD_MISSING"],
]) {
  if (!job.includes(value)) throw new Error(message);
}

function envValue(name) {
  const match = job.match(new RegExp(`^\\s+${name}:\\s*([^\\n#]+)\\s*$`, "m"));
  return match?.[1].trim();
}

const platformSecret = envValue("JWT_SECRET");
const onboardingSecret = envValue("ONBOARDING_SESSION_SECRET");
if (!platformSecret) throw new Error("ONBOARDING_PLATFORM_SESSION_SECRET_MISSING");
if (!onboardingSecret) throw new Error("ONBOARDING_DEDICATED_SESSION_SECRET_MISSING");
if (platformSecret.length < 32 || onboardingSecret.length < 32) {
  throw new Error("ONBOARDING_SESSION_SECRET_TOO_SHORT");
}
if (platformSecret === onboardingSecret) {
  throw new Error("ONBOARDING_SESSION_SECRET_REUSE_DENIED");
}
if (![platformSecret, onboardingSecret].every(value => value.startsWith("ci-only-synthetic-"))) {
  throw new Error("ONBOARDING_GATE_STATIC_SECRET_MUST_BE_SYNTHETIC");
}

const ordered = [
  "./scripts/provision-test-database.sh",
  "pnpm test:onboarding-config",
  "pnpm check:onboarding",
  "pnpm test:onboarding",
  "pnpm build:onboarding",
];
, "m"));
}

let previous = -1;
for (const command of ordered) {
  const index = exactRunIndex(command);
  if (index < 0 || index <= previous) {
    throw new Error("ONBOARDING_GATE_ORDER_INVALID");
  }
  previous = index;
}

if (/\$\{\{\s*secrets\./.test(job)) throw new Error("ONBOARDING_GATE_MUST_NOT_USE_SECRETS");
if (/\b(?:deploy|ssh|scp|rsync|curl|wget)\b/i.test(job)) {
  throw new Error("ONBOARDING_GATE_HAS_EXTERNAL_OR_DEPLOY_STEP");
}

console.log("ONBOARDING_CI_CONTRACT=PASS");
