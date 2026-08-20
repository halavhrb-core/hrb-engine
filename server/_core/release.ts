import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import * as db from "../db";
import { ENV } from "./env";

/**
 * Release identity and operational readiness surface.
 *
 * These endpoints exist to satisfy a single hard requirement: proving that the
 * Git commit, the build artifact, and the process answering public traffic are
 * the same thing. Every value is derived from the running artifact or the
 * environment injected by the deployment pipeline. Nothing is invented, and no
 * placeholder is ever returned in place of an unknown value.
 */

type ReleaseIdentity = {
  commit: string | null;
  branch: string | null;
  buildId: string | null;
  builtAt: string | null;
  assetDigest: string | null;
};

type DependencyState = "ok" | "degraded" | "unconfigured" | "closed";

type DependencyReport = {
  name: string;
  state: DependencyState;
  detail: string;
};

const UNKNOWN = null;

function readEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : UNKNOWN;
}

function resolveDistDirectory(): string {
  return process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../..", "dist", "public")
    : path.resolve(import.meta.dirname, "public");
}

/**
 * Hashes the served entry document. This is the value that must match the
 * artifact published by the pipeline; it is what makes "deployed SHA" a
 * verifiable claim rather than an assertion.
 */
function computeAssetDigest(): string | null {
  try {
    const indexPath = path.join(resolveDistDirectory(), "index.html");
    const contents = fs.readFileSync(indexPath);
    return createHash("sha256").update(contents).digest("hex");
  } catch {
    return UNKNOWN;
  }
}

let cachedIdentity: ReleaseIdentity | null = null;

export function releaseIdentity(): ReleaseIdentity {
  if (cachedIdentity) return cachedIdentity;
  cachedIdentity = {
    commit: readEnv("HRB_RELEASE_COMMIT") ?? readEnv("GIT_COMMIT_SHA"),
    branch: readEnv("HRB_RELEASE_BRANCH"),
    buildId: readEnv("HRB_BUILD_ID"),
    builtAt: readEnv("HRB_BUILT_AT"),
    assetDigest: computeAssetDigest(),
  };
  return cachedIdentity;
}

async function checkDatabase(): Promise<DependencyReport> {
  try {
    const database = await db.getDb();
    if (!database) {
      return {
        name: "database",
        state: "unconfigured",
        detail: "DATABASE_URL is not configured for this process",
      };
    }
    await database.execute(sql`SELECT 1`);
    return { name: "database", state: "ok", detail: "connection verified" };
  } catch (error) {
    return {
      name: "database",
      state: "degraded",
      detail: error instanceof Error ? error.name : "unknown failure",
    };
  }
}

/**
 * Reports whether Microsoft login can actually complete, without exposing any
 * secret, client identifier, or tenant identifier.
 */
async function checkMicrosoftIdentity(): Promise<DependencyReport> {
  const hasSecret = Boolean(ENV.microsoftClientSecret);
  try {
    const database = await db.getDb();
    if (!database) {
      return {
        name: "microsoft_identity",
        state: "unconfigured",
        detail: "provider configuration store unavailable",
      };
    }
    const result = await database.execute(sql`
      SELECT is_enabled FROM oauth_providers
      WHERE tenant_id = ${ENV.defaultTenantId} AND provider = 'microsoft'
      LIMIT 1
    `);
    const row = result.rows[0] as { is_enabled?: boolean } | undefined;
    if (!row) {
      return {
        name: "microsoft_identity",
        state: "unconfigured",
        detail: "provider row absent for the active tenant",
      };
    }
    if (!row.is_enabled) {
      return {
        name: "microsoft_identity",
        state: "closed",
        detail: "provider configured but intentionally disabled",
      };
    }
    if (!hasSecret) {
      return {
        name: "microsoft_identity",
        state: "degraded",
        detail: "provider enabled while the server secret is absent",
      };
    }
    return { name: "microsoft_identity", state: "ok", detail: "provider enabled and secret present" };
  } catch (error) {
    return {
      name: "microsoft_identity",
      state: "degraded",
      detail: error instanceof Error ? error.name : "unknown failure",
    };
  }
}

/**
 * Maps readiness rather than capability: a closed gate is a correct state, not
 * a fault, so it must never be reported as a failure.
 */
function checkMaps(): DependencyReport[] {
  const browserKeyCompiled = (() => {
    try {
      const distDirectory = resolveDistDirectory();
      const assetsDirectory = path.join(distDirectory, "assets");
      const files = fs.readdirSync(assetsDirectory).filter(name => name.endsWith(".js"));
      return files.some(name =>
        fs.readFileSync(path.join(assetsDirectory, name), "utf8").includes("maps.googleapis.com/maps/api/js"),
      );
    } catch {
      return false;
    }
  })();

  const serverGateOpen = process.env.HRB_GOOGLE_MAPS_SERVER_ENABLED === "true";
  const serverKeyPresent = Boolean(process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim());

  return [
    {
      name: "maps_browser",
      state: browserKeyCompiled ? "ok" : "unconfigured",
      detail: browserKeyCompiled
        ? "browser loader present in the served build"
        : "VITE_GOOGLE_MAPS_BROWSER_KEY was absent at build time",
    },
    {
      name: "maps_server",
      state: !serverGateOpen ? "closed" : serverKeyPresent ? "ok" : "degraded",
      detail: !serverGateOpen
        ? "server gate intentionally closed"
        : serverKeyPresent
          ? "gate open and server key present"
          : "gate open while the server key is absent",
    },
  ];
}

function respondVersion(res: Response) {
  const identity = releaseIdentity();
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    service: "hrb-engine",
    commit: identity.commit,
    branch: identity.branch,
    buildId: identity.buildId,
    builtAt: identity.builtAt,
    assetDigest: identity.assetDigest,
  });
}

function respondHealth(res: Response) {
  // This is deliberately liveness only. Dependency health remains available
  // through `/ready`, which must not be exposed as a fabricated 200 response.
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ ok: true, service: "hrb-engine" });
}

export function registerReleaseRoutes(app: Express) {
  // `/api/*` is the public verification namespace. Keep the historical root
  // routes as aliases for existing operational probes, but register both before
  // the frontend catch-all so `/api/health` and `/api/version` can never fall
  // through to index.html.
  app.get(["/version", "/api/version"], (_req: Request, res: Response) => respondVersion(res));
  app.get(["/healthz", "/api/health"], (_req: Request, res: Response) => respondHealth(res));

  app.get("/ready", async (_req: Request, res: Response) => {
    const dependencies = [await checkDatabase(), await checkMicrosoftIdentity(), ...checkMaps()];
    // Only a hard dependency failure blocks readiness. Deliberately closed
    // gates and unconfigured optional integrations are reported transparently
    // but do not fabricate a passing or failing verdict.
    const blocking = dependencies.filter(item => item.name === "database" && item.state !== "ok");
    const ready = blocking.length === 0;
    res.setHeader("Cache-Control", "no-store");
    res.status(ready ? 200 : 503).json({
      ready,
      release: releaseIdentity(),
      dependencies,
    });
  });
}
