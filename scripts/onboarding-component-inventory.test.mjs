import assert from "node:assert/strict";
import test from "node:test";
import {
  createOnboardingComponentInventory,
  readRuntimeLockComponent,
} from "./onboarding-component-inventory.mjs";

const runtimeLock = {
  packages: {
    "node_modules/express": { version: "4.22.3", license: "MIT" },
    "node_modules/zod": { version: "4.6.7", license: "MIT" },
  },
};

test("emits exact observed client and server identities", () => {
  const result = createOnboardingComponentInventory({
    sourceSha: "a".repeat(40),
    clientComponents: [{ name: "react", version: "19.2.1", license: "MIT", moduleCount: 8 }],
    serverPackageNames: ["express", "zod"],
    runtimeLock,
  });
  assert.equal(result.counts.total, 3);
  assert.equal(result.counts.clientBundle, 1);
  assert.equal(result.counts.serverRuntime, 2);
  assert.equal(result.components.find(item => item.name === "react").moduleCount, 8);
  assert.equal(result.components.find(item => item.name === "express").version, "4.22.3");
});

test("records purpose, impact, test evidence and explicit alternative decision", () => {
  const result = createOnboardingComponentInventory({
    sourceSha: "b".repeat(40),
    clientComponents: [{ name: "react", version: "19.2.1", license: "MIT" }],
    serverPackageNames: [],
    runtimeLock,
  });
  const component = result.components[0];
  assert.equal(component.purpose, "client UI runtime");
  assert.match(component.customerImpact, /setup/);
  assert.equal(component.testEvidence, "OBSERVED_BY_VITE_BUNDLE_MODULE_GRAPH");
  assert.equal(component.alternative.decision, "RETAIN_EXISTING");
});

test("unknown transitive client package stays bounded without invented purpose", () => {
  const result = createOnboardingComponentInventory({
    sourceSha: "c".repeat(40),
    clientComponents: [{ name: "scheduler", version: "0.27.0", license: "MIT" }],
    serverPackageNames: [],
    runtimeLock,
  });
  assert.equal(result.components[0].purpose, "transitive client runtime support");
  assert.match(result.components[0].customerImpact, /no independent capability is claimed/);
});

test("missing and license-file claims stay NOASSERTION", () => {
  const result = createOnboardingComponentInventory({
    sourceSha: "d".repeat(40),
    clientComponents: [
      { name: "one", version: "1.0.0" },
      { name: "two", version: "2.0.0", license: "SEE LICENSE IN LICENSE.md" },
    ],
    serverPackageNames: [],
    runtimeLock,
  });
  assert.equal(result.status, "OBSERVED_COMPONENTS_LICENSE_REVIEW_REQUIRED");
  assert.equal(result.counts.licenseReviewRequired, 2);
  assert.ok(result.components.every(item => item.license === "NOASSERTION"));
});

test("forbidden reviewed package fails closed", () => {
  assert.throws(() => createOnboardingComponentInventory({
    sourceSha: "e".repeat(40),
    clientComponents: [{ name: "@n8n/chat", version: "1.40.3", license: "LicenseRef" }],
    serverPackageNames: [],
    runtimeLock,
  }), /FORBIDDEN_ONBOARDING_COMPONENT/);
});

test("missing exact version fails closed", () => {
  assert.throws(() => createOnboardingComponentInventory({
    sourceSha: "f".repeat(40),
    clientComponents: [{ name: "react", version: "", license: "MIT" }],
    serverPackageNames: [],
    runtimeLock,
  }), /COMPONENT_IDENTITY_INCOMPLETE/);
});

test("missing server component in scoped runtime lock fails closed", () => {
  assert.throws(() => readRuntimeLockComponent(runtimeLock, "pg"), /RUNTIME_LOCK_COMPONENT_MISSING/);
});

test("duplicate observed component in one scope fails closed", () => {
  assert.throws(() => createOnboardingComponentInventory({
    sourceSha: "1".repeat(40),
    clientComponents: [
      { name: "react", version: "19.2.1", license: "MIT" },
      { name: "react", version: "19.2.1", license: "MIT" },
    ],
    serverPackageNames: [],
    runtimeLock,
  }), /DUPLICATE_COMPONENT/);
});

test("coverage gaps remain explicit and acceptance remains false", () => {
  const result = createOnboardingComponentInventory({
    sourceSha: "2".repeat(40), clientComponents: [], serverPackageNames: [], runtimeLock,
  });
  assert.equal(result.coverage.transitiveServerLockClosureIncluded, false);
  assert.equal(result.coverage.productionRuntimeVerified, false);
  assert.equal(result.acceptance, "NOT_ACCEPTED");
  assert.equal(result.missingCoverage.length, 3);
});
