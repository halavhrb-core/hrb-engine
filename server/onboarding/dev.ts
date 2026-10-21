import "dotenv/config";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ONBOARDING_PAGE_PATHS, readOnboardingConfig } from "./config";

if (process.env.NODE_ENV === "production") throw new Error("DEVELOPMENT_PREVIEW_ONLY");
const { databaseUrl, publicOrigin, port, sessionSecret } = readOnboardingConfig(process.env);
process.env.DATABASE_URL = databaseUrl;
process.env.PUBLIC_APP_URL = publicOrigin;
process.env.JWT_SECRET = sessionSecret;

// Keep Vite out of the production server's dependency graph. UI and API share
// one origin, preserving browser session cookies and the existing origin guard.
const { createOnboardingApp } = await import("./app");
const { createServer: createViteServer } = await import("vite");
const app = createOnboardingApp("DEVELOPMENT_UNACCEPTED", publicOrigin);
const server = createServer(app);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const vite = await createViteServer({
  configFile: path.join(root, "vite.onboarding.config.ts"),
  appType: "custom",
  server: { middlewareMode: true, hmr: { server }, allowedHosts: [new URL(publicOrigin).hostname] },
});
app.use((req, res, next) => {
  // Prevent Vite from serving the full platform's index.html during development.
  if (req.path === "/index.html") { res.status(404).send("المسار خارج نطاق حزمة المعاينة"); return; }
  next();
});
app.use(vite.middlewares);
app.get(ONBOARDING_PAGE_PATHS, async (req, res, next) => {
  try {
    const template = await readFile(path.join(root, "client/onboarding.html"), "utf8");
    const html = await vite.transformIndexHtml(req.originalUrl, template);
    res.status(200).type("html").send(html);
  } catch (error) { next(error); }
});
app.use((_req, res) => res.status(404).send("المسار خارج نطاق حزمة المعاينة"));
app.use((error: unknown, _req: import("express").Request, res: import("express").Response, _next: import("express").NextFunction) => {
  // Do not echo source paths, connection strings or provider errors to the UI.
  res.status(500).send("تعذر تجهيز المعاينة؛ راجع سجل التطوير المحلي.");
  console.error("ONBOARDING_PREVIEW_RENDER_FAILED", error instanceof Error ? error.name : "Error");
});
server.on("error", async () => { await vite.close(); console.error("ONBOARDING_PREVIEW_LISTEN_FAILED"); process.exitCode = 1; });
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  server.close();
  server.closeAllConnections();
  await vite.close();
}
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());
server.listen(port, "127.0.0.1", () => console.log(`HRB development preview: http://127.0.0.1:${port} (NOT ACCEPTED)`));
