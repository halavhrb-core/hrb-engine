import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = relativePath => readFileSync(path.join(root, relativePath), "utf8");
const escapeRegex = value => value.replace(/[|\\{}()[\]^$+*?.-]/g, "\\$&");
const forbidden = [
  "@builder.io/jsx-loc-internals",
  "@builder.io/vite-plugin-jsx-loc",
  "@n8n/chat",
  "vite-plugin-manus-runtime",
];

test("records the exact reviewed package versions", () => {
  const manifest = JSON.parse(read("package.json"));
  assert.equal(manifest.devDependencies["@builder.io/vite-plugin-jsx-loc"], "^0.1.1");
  assert.equal(manifest.devDependencies["vite-plugin-manus-runtime"], "0.0.59");
  assert.equal(manifest.dependencies["@n8n/chat"], "1.40.3");
});

test("keeps platform-only Builder tooling outside the dedicated onboarding Vite config", () => {
  const platformConfig = read("vite.config.ts");
  const onboardingConfig = read("vite.onboarding.config.ts");
  assert.match(platformConfig, /@builder\.io\/vite-plugin-jsx-loc/);
  for (const name of forbidden) assert.doesNotMatch(onboardingConfig, new RegExp(escapeRegex(name)));
});

test("keeps reviewed packages out of the onboarding runtime lock", () => {
  const runtimeLock = JSON.parse(read("config/onboarding-runtime-lock.json"));
  const rootDependencies = runtimeLock.packages?.[""]?.dependencies ?? {};
  const packagePaths = Object.keys(runtimeLock.packages ?? {});
  for (const name of forbidden) {
    assert.equal(rootDependencies[name], undefined);
    assert.equal(packagePaths.some(packagePath => packagePath === "node_modules/" + name || packagePath.includes("/node_modules/" + name)), false);
  }
});

test("fails the build if a reviewed package reaches runtime or exported source dependencies", () => {
  const build = read("scripts/build-onboarding.mjs");
  for (const name of forbidden) assert.match(build, new RegExp("['\"]" + escapeRegex(name) + "['\"]"));
  assert.match(build, /UNREVIEWED_LICENSE_RUNTIME_DEPENDENCY/);
  assert.match(build, /UNREVIEWED_LICENSE_CLIENT_DEPENDENCY/);
  assert.match(build, /UNREVIEWED_LICENSE_SOURCE_DEPENDENCY/);
  assert.match(build, /ARTIFACT_INPUT_GATE_ENFORCED_NOT_ACCEPTED/);
});

test("keeps the explicit onboarding source dependency lists free of reviewed packages", () => {
  const build = read("scripts/build-onboarding.mjs");
  const sourcePackages = build.match(/const sourcePackageNames = \[([\s\S]*?)\];/)?.[1];
  const sourceDevPackages = build.match(/const sourceDevNames = \[([\s\S]*?)\];/)?.[1];
  assert.ok(sourcePackages);
  assert.ok(sourceDevPackages);
  for (const name of forbidden) {
    assert.doesNotMatch(sourcePackages, new RegExp(escapeRegex(name)));
    assert.doesNotMatch(sourceDevPackages, new RegExp(escapeRegex(name)));
  }
});

test("pins the scoped build to the dedicated onboarding config", () => {
  const build = read("scripts/build-onboarding.mjs");
  assert.match(build, /configFile: path\.join\(root, "vite\.onboarding\.config\.ts"\)/);
  assert.doesNotMatch(build, /configFile: path\.join\(root, "vite\.config\.ts"\)/);
});

test("records actual client bundle packages and consumes the inventory fail closed", () => {
  const vite = read("vite.onboarding.config.ts");
  const build = read("scripts/build-onboarding.mjs");
  assert.match(vite, /const moduleIds =/);
  assert.match(vite, /lastIndexOf\(marker\)/);
  assert.match(vite, /client-packages\.json/);
  assert.match(vite, /client-components\.json/);
  assert.match(build, /client-packages\.json/);
  assert.match(build, /client-components\.json/);
  assert.match(build, /component-inventory\.json/);
  assert.match(build, /observedClientBundledPackages/);
  assert.match(build, /UNREVIEWED_LICENSE_CLIENT_DEPENDENCY/);
});

test("exports the license gate and keeps it in the repeatable source config suite", () => {
  const build = read("scripts/build-onboarding.mjs");
  assert.match(build, /"scripts\/onboarding-license-scope\.test\.mjs"/);
  assert.match(build, /"scripts\/onboarding-session-boundary\.test\.mjs"/);
  assert.match(build, /"test:config": "node --experimental-strip-types --test scripts\/onboarding-config\.test\.mjs scripts\/onboarding-license-scope\.test\.mjs scripts\/onboarding-component-inventory\.test\.mjs scripts\/onboarding-session-boundary\.test\.mjs"/);
});


test("exports the acceptance-manifest verifier with the source candidate", () => {
  const build = read("scripts/build-onboarding.mjs");
  const manifest = JSON.parse(read("package.json"));
  assert.match(build, /"scripts\/verify-onboarding-acceptance-manifest\.mjs"/);
  assert.match(build, /"scripts\/verify-onboarding-acceptance-manifest\.test\.mjs"/);
  assert.match(build, /"verify:artifact": "node scripts\/verify-onboarding-acceptance-manifest\.mjs dist-onboarding\/acceptance-manifest\.json"/);
  assert.equal(
    manifest.scripts["verify:onboarding-artifact"],
    "node scripts/verify-onboarding-acceptance-manifest.mjs dist-onboarding/acceptance-manifest.json",
  );
});


test("exports the resumable acceptance runner with both source candidates", () => {
  const build = read("scripts/build-onboarding.mjs");
  const manifest = JSON.parse(read("package.json"));
  assert.match(build, /"scripts\/run-onboarding-acceptance\.mjs"/);
  assert.match(build, /"scripts\/run-onboarding-acceptance\.test\.mjs"/);
  assert.match(build, /accept: "node scripts\/run-onboarding-acceptance\.mjs"/);
  assert.equal(
    manifest.scripts["accept:onboarding"],
    "node scripts/run-onboarding-acceptance.mjs",
  );
});


test("exports the acceptance receipt verifier with both source candidates", () => {
  const build = read("scripts/build-onboarding.mjs");
  const manifest = JSON.parse(read("package.json"));
  assert.match(build, /"scripts\/verify-onboarding-acceptance-receipt\.mjs"/);
  assert.match(build, /"scripts\/verify-onboarding-acceptance-receipt\.test\.mjs"/);
  assert.match(build, /"verify:receipt": "node scripts\/verify-onboarding-acceptance-receipt\.mjs artifacts\/onboarding-acceptance-result\.json"/);
  assert.equal(
    manifest.scripts["verify:onboarding-receipt"],
    "node scripts/verify-onboarding-acceptance-receipt.mjs artifacts/onboarding-acceptance-result.json",
  );
});
