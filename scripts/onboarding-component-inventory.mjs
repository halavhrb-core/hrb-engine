import { normalizeLicenseClaim } from "./sbom-license-evidence.mjs";

export const FORBIDDEN_ONBOARDING_COMPONENTS = Object.freeze([
  "@builder.io/jsx-loc-internals",
  "@builder.io/vite-plugin-jsx-loc",
  "@n8n/chat",
  "vite-plugin-manus-runtime",
]);

const PURPOSES = Object.freeze({
  "@node-rs/argon2": ["credential hashing", "Protects owner credentials at rest."],
  "@tanstack/react-query": ["client query lifecycle", "Keeps setup reads and mutations synchronized."],
  "@trpc/client": ["typed API client", "Carries setup requests through the existing typed boundary."],
  "@trpc/react-query": ["typed React API binding", "Connects setup screens to typed queries and mutations."],
  "@trpc/server": ["typed API server", "Validates and routes setup operations on the server."],
  axios: ["HTTP client", "Supports the existing bounded server-side provider calls."],
  cookie: ["cookie serialization", "Preserves the isolated setup-session cookie contract."],
  "cookie-parser": ["cookie parsing", "Reads the isolated setup-session cookies."],
  dotenv: ["configuration loading", "Loads the existing process configuration without embedding secrets."],
  "drizzle-orm": ["PostgreSQL data access", "Implements tenant-scoped setup persistence."],
  express: ["HTTP runtime", "Serves the isolated setup API and preview surface."],
  jose: ["signed credential verification", "Verifies bounded setup credentials."],
  jsqr: ["local QR decoding fallback", "Decodes permitted local images without uploading them."],
  "lucide-react": ["interface icons", "Provides existing visual cues in the setup UI."],
  nodemailer: ["loopback/authorized email transport", "Supports the existing OTP delivery boundary."],
  pg: ["PostgreSQL driver", "Connects the scoped runtime to PostgreSQL."],
  react: ["client UI runtime", "Renders the isolated setup experience."],
  "react-dom": ["browser renderer", "Mounts the isolated setup UI."],
  superjson: ["typed payload serialization", "Preserves typed values across the existing API boundary."],
  zod: ["input validation", "Rejects malformed setup inputs before persistence."],
});

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

function purposeFor(name) {
  const known = PURPOSES[name];
  return known
    ? { purpose: known[0], customerImpact: known[1] }
    : { purpose: "transitive client runtime support", customerImpact: "Required by an observed setup bundle component; no independent capability is claimed." };
}

function normalizeObservedComponent(item, scope) {
  const name = clean(item?.name);
  const version = clean(item?.version);
  if (!name || !version) throw new Error(`COMPONENT_IDENTITY_INCOMPLETE:${scope}:${name || "UNKNOWN"}`);
  if (FORBIDDEN_ONBOARDING_COMPONENTS.includes(name)) throw new Error(`FORBIDDEN_ONBOARDING_COMPONENT:${name}`);
  const claim = normalizeLicenseClaim(item.license);
  const purpose = purposeFor(name);
  return {
    name,
    version,
    purl: `pkg:npm/${encodeURIComponent(name)}@${version}`,
    license: claim.declared,
    licenseStatus: claim.status,
    sourceLicenseValue: claim.sourceValue,
    scope,
    location: `node_modules/${name}`,
    purpose: purpose.purpose,
    customerImpact: purpose.customerImpact,
    testEvidence: scope === "CLIENT_BUNDLE"
      ? "OBSERVED_BY_VITE_BUNDLE_MODULE_GRAPH"
      : "OBSERVED_BY_ESBUILD_EXTERNAL_IMPORT_AND_SCOPED_RUNTIME_LOCK",
    alternative: {
      decision: "RETAIN_EXISTING",
      candidate: "NO_SOURCE_JUSTIFIED_REPLACEMENT",
      reason: "Existing scoped component retained; no replacement is adopted without source, license, security, compatibility, performance and repeatable acceptance evidence.",
    },
    moduleCount: Number.isInteger(item.moduleCount) && item.moduleCount >= 0 ? item.moduleCount : null,
  };
}

export function readRuntimeLockComponent(runtimeLock, name) {
  const entry = runtimeLock?.packages?.[`node_modules/${name}`];
  if (!entry) throw new Error(`RUNTIME_LOCK_COMPONENT_MISSING:${name}`);
  return { name, version: entry.version, license: entry.license };
}

export function createOnboardingComponentInventory({
  sourceSha,
  clientComponents,
  serverPackageNames,
  runtimeLock,
}) {
  if (!Array.isArray(clientComponents) || !Array.isArray(serverPackageNames)) {
    throw new Error("COMPONENT_INPUTS_REQUIRED");
  }
  const components = [
    ...clientComponents.map(item => normalizeObservedComponent(item, "CLIENT_BUNDLE")),
    ...serverPackageNames.map(name => normalizeObservedComponent(readRuntimeLockComponent(runtimeLock, name), "SERVER_RUNTIME")),
  ].sort((a, b) => `${a.name}@${a.version}:${a.scope}`.localeCompare(`${b.name}@${b.version}:${b.scope}`));
  const keys = new Set();
  for (const component of components) {
    const key = `${component.name}@${component.version}:${component.scope}`;
    if (keys.has(key)) throw new Error(`DUPLICATE_COMPONENT:${key}`);
    keys.add(key);
  }
  const reviewRequired = components.filter(item => item.license === "NOASSERTION");
  return {
    schemaVersion: 1,
    scope: "REGISTRATION_AND_INITIAL_SETUP",
    sourceSha,
    status: reviewRequired.length === 0
      ? "OBSERVED_COMPONENTS_LICENSE_DECLARATIONS_UNVERIFIED"
      : "OBSERVED_COMPONENTS_LICENSE_REVIEW_REQUIRED",
    coverage: {
      clientBundleObserved: true,
      serverExternalImportsObserved: true,
      transitiveServerLockClosureIncluded: false,
      buildToolchainIncluded: false,
      productionRuntimeVerified: false,
    },
    counts: {
      total: components.length,
      clientBundle: components.filter(item => item.scope === "CLIENT_BUNDLE").length,
      serverRuntime: components.filter(item => item.scope === "SERVER_RUNTIME").length,
      licenseReviewRequired: reviewRequired.length,
    },
    components,
    missingCoverage: [
      "Server transitive lock closure remains in the scoped runtime lock and is not presented as an observed direct runtime import.",
      "Build/test toolchain components are outside the customer runtime inventory.",
      "Installed license text hashes, vulnerabilities, performance and production behavior require separate exact-artifact receipts.",
    ],
    acceptance: "NOT_ACCEPTED",
  };
}
