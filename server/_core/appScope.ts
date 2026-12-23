import type { RequestHandler } from "express";
import { apps, originOf, selectScope, summaryPath, sessionPath, logoutPath, type AppScope } from "../../shared/app-scopes.mjs";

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
  const logout = req.originalUrl.split("?", 1)[0].replace(/\/+$/, "").toLowerCase() === logoutPath;
  if (logout && !origins.has(origin) && origin && origin !== originOf("business") &&
      origin !== "capacitor://localhost" &&
      !(host === "localhost" && /^https?:\/\/localhost(:\d+)?$/.test(origin)) &&
      !(host === "127.0.0.1" && /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin))) {
    res.status(403).end();
    return;
  }
  if (!origins.has(origin) && !req.originalUrl.startsWith(summaryPath) &&
      !req.originalUrl.startsWith(sessionPath)) {
    // The Business SPA fallback must not turn retired product URLs into UI pages.
    if (/^\/(?:agri|farm|farms|office|ledger|smart-house|house|sawti|sectors\/agriculture|locations\/farms|apps\/(?:farm|office|ledger|smart-house|sawti))(?:[/?]|$)/i.test(req.originalUrl)) {
      res.status(404).end();
      return;
    }
    return next();
  }

  res.vary("Origin");
  res.setHeader("Cache-Control", "private, no-store");
  const isLogout = req.originalUrl === logoutPath;
  const preflight = isLogout && req.method === "OPTIONS" &&
    req.headers["access-control-request-method"] === "POST" &&
    req.headers["access-control-request-headers"]?.trim().toLowerCase() === "x-hrb-logout";
  const exit = isLogout && req.method === "POST" && req.headers["x-hrb-logout"] === "1";
  const read = req.method === "GET" &&
    (req.originalUrl === sessionPath || req.originalUrl === summaryPath);
  const forbidden = Object.keys(req.headers).some(name =>
    name.startsWith("oai-") || (name.startsWith("x-hrb-") && !(exit && name === "x-hrb-logout")));
  if ((!read && !preflight && !exit) || !specialistScope(req) || forbidden ||
      req.headers.authorization !== undefined || req.headers["transfer-encoding"] !== undefined ||
      Number(req.headers["content-length"] ?? 0) !== 0) {
    res.status(403).end();
    return;
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  if (preflight) {
    res.setHeader("Access-Control-Allow-Methods", "POST");
    res.setHeader("Access-Control-Allow-Headers", "X-HRB-Logout");
    res.status(204).end();
    return;
  }
  next();
};
