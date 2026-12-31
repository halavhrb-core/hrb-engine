import type { RequestHandler } from "express";

// Scope comes from this service's image. Never select a product from a request.
export function assertBusinessServer(env: Record<string, string | undefined>) {
  if (env.VITE_HRB_APP_SCOPE !== "business" || env.HRB_APP_SCOPE !== "business") {
    throw new Error("hrb-engine requires the Business image");
  }
}

// Stop the generic SPA fallback before it creates a login intent for an unrelated UI.
// Keep API, webhook, native and verification endpoints on their existing handlers.
const retired = /^\/(?:agri|agriculture|farm|farms|office|office-services|ledger|smart-house|house|sawti|sectors\/(?:agriculture|office|office-services)|locations\/farms|apps\/(?!business(?:\/|$))[^/]+)(?:\/|$)/i;
function uiPath(value: string): string {
  const path = decodeURIComponent(value.split(/[?#]/, 1)[0]).replace(/[\\/]+/g, "/");
  return new URL(path, "https://hrb.it.com/").pathname;
}

export const businessBoundary: RequestHandler = (req, res, next) => {
  const host = req.headers.host?.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (host?.endsWith(".hrb.it.com") && host !== "www.hrb.it.com") return res.status(421).end();
  if (!["GET", "HEAD"].includes(req.method) || /^\/api(?:\/|$)/i.test(req.path)) return next();
  let unrelated = false;
  try {
    const path = uiPath(req.path);
    unrelated = retired.test(path);
    if (/^\/login\/?$/i.test(path)) {
      const params = new URL(req.originalUrl, "https://hrb.it.com").searchParams;
      unrelated ||= params.getAll("app").some(v => v !== "business") ||
        params.getAll("next").some(v => retired.test(uiPath(v)));
    }
  } catch {
    return res.status(400).end();
  }
  if (unrelated) return res.set("Cache-Control", "no-store").status(404).end();
  res.set("X-HRB-App-Scope", "business");
  next();
};
