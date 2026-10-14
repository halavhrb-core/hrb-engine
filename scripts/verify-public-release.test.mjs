import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assessRelease, inspectRelease } from "./verify-public-release.mjs";

const EXPECTED = "0267dd263af43f75e1b3daf3aa3513a920a30ce1";
const OLD = "bd02a9cde160150641d35ce39dd8d4b640e49dde";
const common = {
  health: { ok: true, service: "hrb-engine" },
  pages: { home: true, login: true },
  readiness: { ready: true, dependencies: [{ name: "database", state: "ok" }] },
};

function version(commit = EXPECTED) {
  return {
    commit, canonicalAligned: true, canonicalHead: EXPECTED,
    assetDigest: "a".repeat(64),
  };
}

describe("public HRB release acceptance", () => {
  it("accepts an observed matching SHA, public routes, database and readiness", () => {
    const result = assessRelease({ expectedSha: EXPECTED, version: version(), ...common });
    assert.equal(result.pass, true);
    assert.equal(result.failures.length, 0);
  });
  it("rejects stale release even when its own canonicalAligned claims true", () => {
    const result = assessRelease({
      expectedSha: EXPECTED,
      version: { ...version(OLD), canonicalHead: OLD },
      ...common,
    });
    assert.equal(result.pass, false);
    assert.equal(result.checks.releaseMatchesExpected, false);
    assert.equal(result.checks.embeddedHeadMatchesExpected, false);
  });
  it("keeps 200 liveness separate from 503 readiness", () => {
    const result = assessRelease({
      expectedSha: EXPECTED, version: version(OLD), ...common,
      readiness: { ready: false, dependencies: [{ name: "database", state: "ok" }] },
    });
    assert.equal(result.checks.publicAlive, true);
    assert.equal(result.checks.readiness, false);
    assert.equal(result.pass, false);
  });
  it("rejects missing frontend hash and inaccessible login", () => {
    const result = assessRelease({
      expectedSha: EXPECTED,
      version: { ...version(), assetDigest: null },
      ...common,
      pages: { home: true, login: false },
    });
    assert.deepEqual(result.failures.filter(x => x === "assetDigestKnown" || x === "publicLogin"),
      ["publicLogin", "assetDigestKnown"]);
  });
  it("probes all five required paths with synthetic fetch responses", async () => {
    const routes = [];
    const f = async url => {
      const route = new URL(url).pathname;
      routes.push(route);
      const data = route === "/api/version" ? version()
        : route === "/api/health" ? common.health
        : route === "/ready" ? common.readiness : null;
      return {
        status: 200,
        headers: { get: () => data === null ? "text/html; charset=utf-8" : "application/json" },
        json: async () => data,
      };
    };
    const result = await inspectRelease({ origin: "https://hrb.it.com", expectedSha: EXPECTED, fetchFn: f });
    assert.equal(result.pass, true);
    assert.deepEqual(routes.sort(), ["/", "/api/health", "/api/version", "/login", "/ready"].sort());
  });
  it("rejects untrusted HTTP origins and invalid expected SHA", async () => {
    await assert.rejects(() => inspectRelease({ origin: "http://hrb.it.com", expectedSha: EXPECTED }), /REQUIRE_HTTPS/);
    await assert.rejects(() => inspectRelease({ origin: "https://hrb.it.com", expectedSha: "invalid" }), /EXPECTED_SHA_REQUIRED/);
  });
});
