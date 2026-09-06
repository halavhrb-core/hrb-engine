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
 * the same thing. Every value is derived from the running artifact, the
 * canonical repository ref, or the deployment environment. Nothing is invented,
 * and no placeholder is ever returned in place of an unknown value.
 */

type ReleaseIdentity = {
  commit: string | null;
  branch: string | null;
  buildId: string | null;
  builtAt: string | null;
  assetDigest: string | null;
  canonicalHead: string | null;
  canonicalAligned: boolean;
};

type DependencyState = "ok" | "degraded" | "unconfigured" | "closed";

type DependencyReport = {
  name: string;
  state: DependencyState;
  detail: string;
};

const UNKNOWN = null;
const SHA40 = /^[0-9a-f]{40}$/i;
const CANONICAL_BRANCH = process.env.HRB_CANONICAL_BRANCH?.trim() || "hrb-phase3-orchestration";
const CANONICAL_REPOSITORY = process.env.HRB_REPO_DIR?.trim() || "/opt/hrb-engine";

function readEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : UNKNOWN;
}

function normalizeSha(value: string | null | undefined): string | null {
  const candidate = value?.trim();
  return candidate && SHA40.test(candidate) ? candidate.toLowerCase() : UNKNOWN;
}

function resolveDistDirectory(): string {
  return process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../..", "dist", "public")
    : path.resolve(import.meta.dirname, "public");
}

/**
 * A production build is executed from /opt/hrb-engine-releases/<40-char SHA>
 * and the bundled server lives in that release's dist directory. Deriving the
 * commit from the artifact path gives us a second identity source even when a
 * service environment variable was omitted.
 */
function readArtifactCommit(): string | null {
  if (process.env.NODE_ENV !== "production") return UNKNOWN;
  try {
    const releaseDirectory = path.resolve(import.meta.dirname, "..");
    return normalizeSha(path.basename(releaseDirectory));
  } catch {
    return UNKNOWN;
  }
}

function readRefFile(refPath: string): string | null {
  try {
    return normalizeSha(fs.readFileSync(refPath, "utf8"));
  } catch {
    return UNKNOWN;
  }
}

/**
 * Reads the canonical remote-tracking ref without invoking a shell. The normal
 * loose ref is preferred; packed-refs is the safe fallback after git pruning or
 * ref packing. If neither can prove a SHA, readiness fails closed.
 */
function readCanonicalHead(): string | null {
  const gitDirectory = path.join(CANONICAL_REPOSITORY, ".git");
  const refName = `refs/remotes/origin/${CANONICAL_BRANCH}`;
  const loose = readRefFile(path.join(gitDirectory, ...refName.split("/")));
  if (loose) return loose;

  try {
    const packed = fs.readFileSync(path.join(gitDirectory, "packed-refs"), "utf8");
    for (const line of packed.split(/\r?\n/)) {
      if (!line || line.startsWith("#") || line.startsWith("^")) continue;
      const [sha, name] = line.trim().split(/\s+/, 2);
      if (name === refName) return normalizeSha(sha);
    }
  } catch {
    return UNKNOWN;
  }
  return UNKNOWN;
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

export function releaseIdentity(): ReleaseIdentity {
  const environmentCommit = normalizeSha(readEnv("HRB_RELEASE_COMMIT") ?? readEnv("GIT_COMMIT_SHA"));
  const artifactCommit = readArtifactCommit();
  // In production, the running artifact path is the strongest identity source.
  // Mutable service/env metadata can be stale after rollback or cutover, so it
  // is only a fallback when the artifact itself cannot prove a release SHA.
  const commit = process.env.NODE_ENV === "production"
    ? artifactCommit ?? environmentCommit
    : environmentCommit ?? artifactCommit;
  const canonicalHead = readCanonicalHead();
  const canonicalAligned = Boolean(commit && canonicalHead && commit === canonicalHead);
  const explicitBranch = readEnv("HRB_RELEASE_BRANCH");

  return {
    commit,
    branch: explicitBranch ?? (canonicalAligned ? CANONICAL_BRANCH : UNKNOWN),
    buildId: readEnv("HRB_BUILD_ID"),
    builtAt: readEnv("HRB_BUILT_AT"),
    assetDigest: computeAssetDigest(),
    canonicalHead,
    canonicalAligned,
  };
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

function checkReleaseIdentity(identity: ReleaseIdentity): DependencyReport {
  if (process.env.NODE_ENV !== "production") {
    return { name: "release_identity", state: "closed", detail: "canonical production alignment is enforced in production" };
  }
  if (!identity.commit) {
    return { name: "release_identity", state: "degraded", detail: "running artifact commit is unproven" };
  }
  if (!identity.canonicalHead) {
    return { name: "release_identity", state: "degraded", detail: "canonical remote-tracking commit is unproven" };
  }
  if (!identity.canonicalAligned) {
    return { name: "release_identity", state: "degraded", detail: "running artifact does not match canonical remote head" };
  }
  if (!identity.assetDigest) {
    return { name: "release_identity", state: "degraded", detail: "served frontend artifact digest is unproven" };
  }
  return { name: "release_identity", state: "ok", detail: "running commit and served artifact match canonical release identity" };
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
    canonicalHead: identity.canonicalHead,
    canonicalAligned: identity.canonicalAligned,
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
    const release = releaseIdentity();
    const dependencies = [checkReleaseIdentity(release), await checkDatabase(), await checkMicrosoftIdentity(), ...checkMaps()];
    // Production readiness requires both the hard data dependency and exact
    // canonical release identity. Deliberately closed or unconfigured optional
    // integrations stay visible without fabricating a failure.
    const blocking = dependencies.filter(item =>
      (item.name === "database" || item.name === "release_identity") && item.state !== "ok" && item.state !== "closed",
    );
    const ready = blocking.length === 0;
    res.setHeader("Cache-Control", "no-store");
    res.status(ready ? 200 : 503).json({
      ready,
      release,
      dependencies,
    });
  });
}
