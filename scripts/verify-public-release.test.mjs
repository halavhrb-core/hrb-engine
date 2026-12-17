import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assessRelease, inspectRelease } from "./verify-public-release.mjs";

const EXPECTED = "0267dd263af43f75e1b3daf3aa3513a920a30ce1";
const OLD = "bd02a9cde160150641d35ce39dd8d4b640e49dde";
const common = {
  health: { ok: true, service: "hrb-engine" },
  pages: { home: true, login: true },
  readiness: { ready: true, release: version(), dependencies: [
    { name: "database", state: "ok" },
    { name: "release_identity", state: "ok" },
    { name: "maps_server", state: "closed" },
  ] },
};

function version(commit = EXPECTED) {
  return {
    service: "hrb-engine", commit, canonicalAligned: true, canonicalHead: EXPECTED,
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
  it("rejects non-200 identity, health or readiness responses even with positive payloads", async () => {
    const bodies = { "/api/version": version(), "/api/health": common.health, "/ready": common.readiness };
    for (const failingPath of Object.keys(bodies)) {
      const result = await inspectRelease({
        origin: "https://hrb.it.com", expectedSha: EXPECTED,
        fetchFn: async url => {
          const route = new URL(url).pathname;
          return {
            status: route === failingPath ? 503 : 200,
            headers: { get: () => route in bodies ? "application/json" : "text/html" },
            json: async () => bodies[route],
          };
        },
      });
      assert.equal(result.pass, false, failingPath);
      assert.ok(Object.values(result.httpStatus).includes(503));
    }
  });
  it("rejects a different version from readiness and inconsistent dependency evidence", () => {
    for (const [override, failure] of [
      [{ release: version(OLD) }, "sameRelease"],
      [{ release: { ...version(), assetDigest: "b".repeat(64) } }, "sameRelease"],
      [{ dependencies: {} }, "postgres"],
      [{ dependencies: common.readiness.dependencies.filter(x => x.name !== "release_identity") }, "releaseIdentity"],
      [{ dependencies: common.readiness.dependencies.map(x => ({ ...x, state: "ok" })) }, "mapsServerDeferred"],
    ]) {
      const result = assessRelease({
        expectedSha: EXPECTED, version: version(), ...common, readiness: { ...common.readiness, ...override },
      });
      assert.equal(result.pass, false);
      assert.ok(result.failures.includes(failure), failure);
    }
  });
  it("rejects conflicting service or canonical metadata", () => {
    for (const override of [{ canonicalAligned: false }, { canonicalHead: 123 }, { service: "other" }]) {
      const result = assessRelease({ expectedSha: EXPECTED, version: { ...version(), ...override }, ...common });
      assert.equal(result.pass, false);
    }
  });
  it("rejects untrusted HTTP origins and invalid expected SHA", async () => {
    await assert.rejects(() => inspectRelease({ origin: "http://hrb.it.com", expectedSha: EXPECTED }), /REQUIRE_HTTPS/);
    await assert.rejects(() => inspectRelease({ origin: "https://hrb.it.com", expectedSha: "invalid" }), /EXPECTED_SHA_REQUIRED/);
  });
});
