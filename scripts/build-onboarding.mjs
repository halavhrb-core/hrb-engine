import { build as bundleServer } from "esbuild";
import { build as bundleClient } from "vite";
import { createOnboardingComponentInventory } from "./onboarding-component-inventory.mjs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist-onboarding");
let sourceSha = "UNCOMMITTED";
try {
  const status = execFileSync("git", ["status", "--porcelain", "--untracked-files=normal"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  if (!status.trim()) sourceSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
} catch { /* A source snapshot without Git cannot claim an exact clean commit. */ }
mkdirSync(output, { recursive: true });
const server = await bundleServer({
  absWorkingDir: root, entryPoints: ["server/onboarding/start.ts"],
  bundle: true, platform: "node", format: "esm", packages: "external",
  alias: { "@shared": "./shared" }, outfile: path.join(output, "server.mjs"),
  metafile: true, define: { HRB_ONBOARDING_SOURCE_SHA: JSON.stringify(sourceSha) },
});
writeFileSync(path.join(output, "server-inputs.json"), JSON.stringify(server.metafile, null, 2));
await bundleClient({ root: path.join(root, "client"), configFile: path.join(root, "vite.onboarding.config.ts") });
const serverInputs = Object.keys(server.metafile.inputs);
const clientInputs = JSON.parse(readFileSync(path.join(output, "client-inputs.json"), "utf8"));
const clientPackages = JSON.parse(readFileSync(path.join(output, "client-packages.json"), "utf8"));
const clientComponents = JSON.parse(readFileSync(path.join(output, "client-components.json"), "utf8"));
const forbidden = [
  "server/routers.ts", "server/_core/index.ts", "server/evidence/worker.ts",
  "client/src/App.tsx", "client/src/components/InstitutionOperations.tsx",
  "client/src/pages/SubscriberDashboard.tsx", "client/src/pages/ActivationJourneyPage.tsx",
];
const forbiddenLicensePackages = [
  "@builder.io/jsx-loc-internals",
  "@builder.io/vite-plugin-jsx-loc",
  "@n8n/chat",
  "vite-plugin-manus-runtime",
];
for (const input of [...serverInputs, ...clientInputs]) {
  if (forbidden.includes(input) || /server\/routers\/(retail|tenantAdvisor)/.test(input)) throw new Error(`OUT_OF_SCOPE_BUILD_INPUT:${input}`);
  if (input.startsWith("../") || path.isAbsolute(input)) throw new Error("SOURCE_PATH_OUTSIDE_PROJECT");
}
const buildSupport = [
  "client/onboarding.html", "server/onboarding/dev.ts", "server/onboarding/config.ts",
  "scripts/onboarding-config.test.mjs", "scripts/onboarding-license-scope.test.mjs",
  "scripts/onboarding-component-inventory.mjs", "scripts/onboarding-component-inventory.test.mjs",
  "scripts/sbom-license-evidence.mjs", "scripts/onboarding-session-boundary.test.mjs", "scripts/session-rotation-policy.test.mjs",
  "scripts/session-management-policy.test.mjs", "server/auth/sessionManagementPolicy.ts",
  "server/auth/sessionRotationPolicy.ts", "scripts/onboarding-scan-draft.test.mjs",
  "scripts/onboarding-prefill-review.test.mjs", "server/onboarding/prefillReview.ts",
  "scripts/onboarding-prefill-inventory.test.mjs", "server/onboarding/prefillInventory.ts",
  "scripts/onboarding-prefill-receipt.test.mjs", "server/onboarding/prefillReceipt.ts",
  "server/_core/types/manusTypes.ts", "tsconfig.json", "tsconfig.onboarding.json",
  "vite.onboarding.config.ts", "vitest.onboarding.config.ts",
  "scripts/build-onboarding.mjs", "scripts/run-onboarding-acceptance.mjs",
  "scripts/run-onboarding-acceptance.test.mjs", "scripts/verify-onboarding-acceptance-receipt.mjs",
  "scripts/verify-onboarding-acceptance-receipt.test.mjs", "scripts/verify-onboarding-acceptance-manifest.mjs",
  "scripts/verify-onboarding-acceptance-manifest.test.mjs", "server/onboarding/app.test.ts",
  "server/onboarding/enrollment.db.test.ts",
  "config/onboarding-runtime-lock.json",
];
const sourceInputs = [...new Set([...serverInputs, ...clientInputs, ...buildSupport])].sort();
const receipts = sourceInputs.map(file => ({ path: file, sha256: createHash("sha256").update(readFileSync(path.join(root, file))).digest("hex") }));
const originalPackage = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const runtimePackages = new Set();
for (const result of Object.values(server.metafile.outputs)) for (const item of result.imports || []) {
  if (!item.external || item.path.startsWith("node:") || ["crypto", "path", "http", "fs", "url", "net", "os", "util", "buffer"].includes(item.path)) continue;
  runtimePackages.add(item.path.startsWith("@") ? item.path.split("/").slice(0, 2).join("/") : item.path.split("/")[0]);
}
for (const name of forbiddenLicensePackages) {
  if (runtimePackages.has(name)) throw new Error(`UNREVIEWED_LICENSE_RUNTIME_DEPENDENCY:${name}`);
  if (clientPackages.includes(name)) throw new Error(`UNREVIEWED_LICENSE_CLIENT_DEPENDENCY:${name}`);
}
const dependencies = Object.fromEntries([...runtimePackages].sort().map(name => {
  const version = originalPackage.dependencies[name];
  if (!version) throw new Error(`UNDECLARED_RUNTIME_DEPENDENCY:${name}`);
  return [name, version];
}));
writeFileSync(path.join(output, "package.json"), JSON.stringify({ name: "hrb-phase1-onboarding-preview", version: "0.0.0", private: true, type: "module", engines: { node: ">=22" }, scripts: { start: "node server.mjs" }, dependencies }, null, 2));
const runtimeLock = JSON.parse(readFileSync(path.join(root, "config/onboarding-runtime-lock.json"), "utf8"));
if (JSON.stringify(runtimeLock.packages?.[""]?.dependencies) !== JSON.stringify(dependencies)) throw new Error("RUNTIME_LOCK_DEPENDENCY_MISMATCH");
copyFileSync(path.join(root, "config/onboarding-runtime-lock.json"), path.join(output, "package-lock.json"));
const componentInventory = createOnboardingComponentInventory({
  sourceSha,
  clientComponents,
  serverPackageNames: [...runtimePackages].sort(),
  runtimeLock,
});
writeFileSync(path.join(output, "component-inventory.json"), JSON.stringify(componentInventory, null, 2));
const files = [];
function inventory(directory) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    if (item.name === "node_modules" || item.name === "source" || item.name === "acceptance-manifest.json") continue;
    const full = path.join(directory, item.name);
    if (item.isDirectory()) inventory(full);
    else if (item.isFile()) files.push({ path: path.relative(output, full), sha256: createHash("sha256").update(readFileSync(full)).digest("hex") });
  }
}
inventory(output);
const sourceDirectory = path.join(output, "source");
for (const file of sourceInputs) {
  const target = path.join(sourceDirectory, file);
  mkdirSync(path.dirname(target), { recursive: true }); copyFileSync(path.join(root, file), target);
}
const sourcePackageNames = [...runtimePackages, "react", "react-dom", "@tanstack/react-query", "@trpc/client", "@trpc/react-query", "lucide-react", "jsqr"];
const sourceDevNames = ["@types/node", "@types/express", "@types/cookie-parser", "@types/pg", "@types/react", "@types/react-dom", "@vitejs/plugin-react", "@tailwindcss/vite", "tailwindcss", "esbuild", "vite", "vitest", "typescript", "tsx"];
for (const name of forbiddenLicensePackages) {
  if (sourcePackageNames.includes(name) || sourceDevNames.includes(name)) throw new Error(`UNREVIEWED_LICENSE_SOURCE_DEPENDENCY:${name}`);
}
writeFileSync(path.join(sourceDirectory, "package.json"), JSON.stringify({
  name: "hrb-onboarding-source-candidate", version: "0.0.0", private: true, type: "module",
  scripts: { dev: "tsx watch server/onboarding/dev.ts", build: "node scripts/build-onboarding.mjs", accept: "node scripts/run-onboarding-acceptance.mjs", "verify:receipt": "node scripts/verify-onboarding-acceptance-receipt.mjs artifacts/onboarding-acceptance-result.json", "verify:artifact": "node scripts/verify-onboarding-acceptance-manifest.mjs dist-onboarding/acceptance-manifest.json", check: "tsc -p tsconfig.onboarding.json", test: "vitest run --config vitest.onboarding.config.ts", "test:config": "node --experimental-strip-types --test scripts/onboarding-config.test.mjs scripts/onboarding-license-scope.test.mjs scripts/onboarding-component-inventory.test.mjs scripts/onboarding-session-boundary.test.mjs scripts/session-rotation-policy.test.mjs scripts/session-management-policy.test.mjs" },
  dependencies: Object.fromEntries([...new Set(sourcePackageNames)].sort().map(name => [name, originalPackage.dependencies[name]])),
  devDependencies: Object.fromEntries(sourceDevNames.map(name => [name, originalPackage.devDependencies[name]])),
}, null, 2));
writeFileSync(path.join(output, "acceptance-manifest.json"), JSON.stringify({
  scope: "REGISTRATION_AND_INITIAL_SETUP", sourceSha, builtAt: new Date().toISOString(),
  sourceFiles: receipts, artifacts: files.sort((a, b) => a.path.localeCompare(b.path)),
  excludedRuntimeInputs: forbidden, acceptance: "NOT_ACCEPTED",
  databaseMigrationClosureVerified: false, dependencyLockVerified: false,
  licenseScopeExclusions: {
    packages: forbiddenLicensePackages,
    observedServerExternalPackages: [...runtimePackages].sort(),
    observedClientBundledPackages: clientPackages,
    componentInventory: {
      path: "component-inventory.json",
      status: componentInventory.status,
      counts: componentInventory.counts,
      coverage: componentInventory.coverage,
    },
    status: "ARTIFACT_INPUT_GATE_ENFORCED_NOT_ACCEPTED",
  },
  sessionBoundary: {
    cookie: "hrb_onboarding_session",
    secretSource: "ONBOARDING_SESSION_SECRET",
    platformSecretReuseDenied: true,
    status: "CODE_GATE_ENFORCED_RUNTIME_ACCEPTANCE_PENDING",
  },
  physicalCameraVerified: false, providerAcceptanceVerified: false,
}, null, 2));
console.log(JSON.stringify({
  sourceSha,
  serverSourceFiles: serverInputs.length,
  clientSourceFiles: clientInputs.length,
  runtimeDependencies: [...runtimePackages].sort(),
  clientBundledPackages: clientPackages,
  observedComponentCount: componentInventory.counts.total,
  componentInventoryStatus: componentInventory.status,
  acceptance: "NOT_ACCEPTED",
}));

