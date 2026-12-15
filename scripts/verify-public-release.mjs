#!/usr/bin/env node
/**
 * Read-only, external acceptance of the deployed HRB release.
 * This is deliberately independent of the application's embedded canonicalHead:
 * an unrefreshed Git remote-tracking ref must not certify a stale release.
 */
import { fileURLToPath } from "node:url";
import path from "node:path";

const SHA = /^[0-9a-f]{40}$/i;

export function assessRelease({ expectedSha, version, health, readiness, pages }) {
  const findings = [];
  const actualSha = typeof version?.commit === "string" && SHA.test(version.commit)
    ? version.commit.toLowerCase() : null;
  const expected = typeof expectedSha === "string" && SHA.test(expectedSha) ? expectedSha.toLowerCase() : null;
  const dependencies = Array.isArray(readiness?.dependencies) ? readiness.dependencies : [];
  const stateOf = name => dependencies.find(item => item?.name === name)?.state;
  const checks = {
    publicAlive: health?.ok === true && health?.service === "hrb-engine",
    publicHome: pages?.home === true,
    publicLogin: pages?.login === true,
    versionService: version?.service === "hrb-engine",
    actualShaKnown: Boolean(actualSha),
    releaseMatchesExpected: Boolean(actualSha && expected && actualSha === expected),
    assetDigestKnown: typeof version?.assetDigest === "string" &&
      /^[0-9a-f]{64}$/i.test(version.assetDigest),
    postgres: stateOf("database") === "ok",
    releaseIdentity: stateOf("release_identity") === "ok",
    mapsServerDeferred: stateOf("maps_server") === "closed",
    sameRelease: Boolean(actualSha && readiness?.release?.commit === version.commit &&
      readiness.release.assetDigest === version.assetDigest &&
      readiness.release.canonicalHead === version.canonicalHead &&
      readiness.release.canonicalAligned === true),
    readiness: readiness?.ready === true,
    embeddedHeadMatchesExpected: Boolean(typeof version?.canonicalHead === "string" &&
      version.canonicalAligned === true && expected &&
      version.canonicalHead.toLowerCase() === expected),
  };
  for (const [name, passed] of Object.entries(checks)) {
    if (!passed) findings.push(name);
  }
  return {
    schemaVersion: 1,
    expectedSha: expected,
    deployedSha: actualSha,
    embeddedHead: typeof version?.canonicalHead === "string" ? version.canonicalHead : null,
    checks,
    pass: findings.length === 0,
    failures: findings,
    note: "HTTP 200 or an embedded canonicalAligned flag alone does not prove current release parity.",
  };
}

export async function inspectRelease({ origin, expectedSha, fetchFn = fetch, timeoutMs = 8000 }) {
  if (!SHA.test(expectedSha ?? "")) throw new Error("EXPECTED_SHA_REQUIRED");
  const parsed = new URL(origin);
  if (parsed.protocol !== "https:" &&
      !(parsed.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname))) {
    throw new Error("REQUIRE_HTTPS_OR_LOCALHOST");
  }
  const base = parsed.origin;
  const read = async (route, json = true) => {
    try {
      const response = await fetchFn(base + route, {
        method: "GET", redirect: "error", cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: json ? "application/json" : "text/html" },
      });
      if (!json) return response.status === 200 &&
        (response.headers?.get?.("content-type") ?? "").toLowerCase().includes("text/html");
      const data = await response.json();
      return { status: response.status, data };
    } catch {
      return json ? { status: null, data: null } : false;
    }
  };
  const [version, health, ready, home, login] = await Promise.all([
    read("/api/version"), read("/api/health"), read("/ready"),
    read("/", false), read("/login", false),
  ]);
  return {
    observedAt: new Date().toISOString(),
    origin: base,
    httpStatus: { version: version.status, health: health.status, readiness: ready.status },
    ...assessRelease({
      expectedSha,
      version: version.status === 200 ? version.data : null,
      health: health.status === 200 ? health.data : null,
      readiness: ready.status === 200 ? ready.data : null,
      pages: { home, login },
    }),
  };
}

function parseArgs(argv) {
  const result = { origin: "https://hrb.it.com", expectedSha: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--expected-sha") result.expectedSha = argv[++i];
    else if (argv[i] === "--origin") result.origin = argv[++i];
    else throw new Error("UNKNOWN_ARGUMENT");
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const report = await inspectRelease(parseArgs(process.argv.slice(2)));
    console.log(JSON.stringify(report, null, 2));
    if (!report.pass) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : "PROBE_FAILED");
    process.exitCode = 2;
  }
}
