import type { RequestHandler } from "express";
import { apps, originOf, selectScope, summaryPath, type AppScope } from "../../shared/app-scopes.mjs";

type Specialist = Exclude<AppScope, "business">;
const specialists = (Object.keys(apps) as AppScope[]).filter(
  (key): key is Specialist => key !== "business",
);
const origins = new Map(specialists.map(key => [originOf(key), key]));
const hosts = new Set(specialists.map(key => new URL(originOf(key)).hostname));
const engine = new URL(originOf("business")).host;

export function assertEngineScope(env: Record<string, string | undefined>) {
  selectScope("business", env, true);
  if (env.HRB_APP_SCOPE !== undefined && env.HRB_APP_SCOPE !== "business") {
    throw new Error("Invalid HRB_APP_SCOPE for hrb-engine");
  }
}

export function specialistScope(req: { headers: { host?: string; origin?: string } }): Specialist | null {
  if (req.headers.host !== engine) return null;
  return origins.get(req.headers.origin ?? "") ?? null;
}

// Origin restricts browser exposure, never identity. Authentication, tenant
// membership, permissions, consent and both service flags live in the procedure.
export const appScopeBoundary: RequestHandler = (req, res, next) => {
  const host = req.headers.host?.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (host && hosts.has(host)) {
    res.status(421).end();
    return;
  }
  const origin = req.headers.origin ?? "";
  if (!origins.has(origin) && !req.originalUrl.startsWith(summaryPath)) {
    // The Business SPA fallback must not turn retired product URLs into UI pages.
    if (/^\/(?:agri|farm|farms|office|ledger|smart-house|house|sawti|sectors\/agriculture|locations\/farms|apps\/(?:farm|office|ledger|smart-house|sawti))(?:[/?]|$)/i.test(req.originalUrl)) {
      res.status(404).end();
      return;
    }
    return next();
  }

  res.vary("Origin");
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET" || req.originalUrl !== summaryPath || !specialistScope(req)
    || req.headers.authorization !== undefined || req.headers["transfer-encoding"] !== undefined
    || Number(req.headers["content-length"] ?? 0) !== 0
    || Object.keys(req.headers).some(name => name.startsWith("x-hrb-") || name.startsWith("oai-"))) {
    res.status(403).end();
    return;
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  next();
};
