import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

/**
 * These are unit tests for the release identity surface only. They deliberately
 * do not stand in for end-to-end deployment proof: matching a deployed SHA
 * requires a real request against a real running release.
 */

const ORIGINAL_ENV = { ...process.env };

async function loadModule() {
  vi.resetModules();
  vi.doMock("../db", () => ({ getDb: async () => null }));
  return import("./release");
}

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.doUnmock("../db");
  vi.resetModules();
});

describe("release identity", () => {
  it("reports null instead of inventing a commit when the pipeline injected nothing", async () => {
    delete process.env.HRB_RELEASE_COMMIT;
    delete process.env.GIT_COMMIT_SHA;
    delete process.env.HRB_RELEASE_BRANCH;
    delete process.env.HRB_BUILD_ID;
    delete process.env.HRB_BUILT_AT;

    const { releaseIdentity } = await loadModule();
    const identity = releaseIdentity();

    expect(identity.commit).toBeNull();
    expect(identity.branch).toBeNull();
    expect(identity.buildId).toBeNull();
    expect(identity.builtAt).toBeNull();
  });

  it("surfaces the commit injected by the deployment pipeline", async () => {
    process.env.HRB_RELEASE_COMMIT = "7d4e96230c167faeec0e160133258747a71077ab";
    process.env.HRB_RELEASE_BRANCH = "integration/hrb-unified-production-candidate";

    const { releaseIdentity } = await loadModule();
    const identity = releaseIdentity();

    expect(identity.commit).toBe("7d4e96230c167faeec0e160133258747a71077ab");
    expect(identity.branch).toBe("integration/hrb-unified-production-candidate");
  });

  it("treats a blank environment value as absent rather than valid", async () => {
    process.env.HRB_RELEASE_COMMIT = "   ";

    const { releaseIdentity } = await loadModule();

    expect(releaseIdentity().commit).toBeNull();
  });

  it("falls back to the generic commit variable when the HRB-specific one is unset", async () => {
    delete process.env.HRB_RELEASE_COMMIT;
    process.env.GIT_COMMIT_SHA = "abcdef1234567890abcdef1234567890abcdef12";

    const { releaseIdentity } = await loadModule();

    expect(releaseIdentity().commit).toBe("abcdef1234567890abcdef1234567890abcdef12");
  });
});


describe("release API route aliases", () => {
  it("registers JSON liveness and version aliases under /api before any frontend fallback", async () => {
    const registered: Array<{ paths: string | string[]; handler: (req: unknown, res: any) => unknown }> = [];
    const app = {
      get: (paths: string | string[], handler: (req: unknown, res: any) => unknown) => {
        registered.push({ paths, handler });
      },
    } as any;
    const { registerReleaseRoutes } = await loadModule();
    registerReleaseRoutes(app);

    const health = registered.find(route => Array.isArray(route.paths) && route.paths.includes("/api/health"));
    const version = registered.find(route => Array.isArray(route.paths) && route.paths.includes("/api/version"));
    expect(health?.paths).toEqual(["/healthz", "/api/health"]);
    expect(version?.paths).toEqual(["/version", "/api/version"]);

    const response = {
      setHeader: vi.fn(),
      status: vi.fn(),
      json: vi.fn(),
    };
    response.status.mockReturnValue(response);
    health!.handler({}, response);

    expect(response.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith({ ok: true, service: "hrb-engine" });
  });
});
