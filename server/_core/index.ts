import "dotenv/config";
import express from "express";
import { createServer } from "node:http";
import net from "node:net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerMicrosoftOAuthRoutes } from "./microsoftOAuth";
import { registerPasswordLoginRoutes } from "./passwordLoginRoutes";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { generateCorrelationId, hrbErrorMiddleware, sanitizeError } from "./errorHandler";
import { registerReleaseRoutes } from "./release";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => server.close(() => resolve(true)));
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port += 1) {
    if (await isPortAvailable(port)) return port;
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

function securityHeaders(req: express.Request, res: express.Response, next: express.NextFunction) {
  const connectSources = [
    "'self'",
    "https://api.openai.com",
    "https://api.deepseek.com",
    "https://maps.googleapis.com",
    "https://maps.gstatic.com",
  ];
  const storageEndpoint = process.env.HRB_S3_ENDPOINT?.trim();
  if (storageEndpoint) {
    try { connectSources.push(new URL(storageEndpoint).origin); } catch { /* invalid config fails in storage gate */ }
  }

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=(self), payment=()");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com https:",
      `connect-src ${connectSources.join(" ")}`,
      "media-src 'self' blob: https:",
      "worker-src 'self' blob:",
    ].join("; "),
  );
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  next();
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "2mb", extended: true }));

  registerReleaseRoutes(app);
  registerOAuthRoutes(app);
  registerMicrosoftOAuthRoutes(app);
  // Mounted alongside the providers so reaching the platform never depends
  // solely on an external identity service the platform does not control.
  registerPasswordLoginRoutes(app);

  app.use("/api/trpc", (req, _res, next) => {
    if (process.env.NODE_ENV === "production" && process.env.HRB_ALLOW_BEARER_AUTH !== "true") {
      delete req.headers.authorization;
    }
    next();
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
      onError({ error }: { error: Error & { message: string } }) {
        const correlationId = generateCorrelationId();
        sanitizeError(error, correlationId);
        const hasSql = /select|insert|update|delete|from|where|table|column|relation|pg_/i.test(error.message ?? "");
        if (hasSql) error.message = `خطأ في قاعدة البيانات [${correlationId}]`;
      },
    }),
  );

  app.use(hrbErrorMiddleware);
  if (process.env.NODE_ENV === "development") await setupVite(app, server);
  else serveStatic(app);

  const preferredPort = Number.parseInt(process.env.PORT || "3000", 10);
  const port = await findAvailablePort(preferredPort);
  server.listen(port, () => console.log(`HRB server listening on port ${port}`));
}

startServer().catch(error => {
  console.error("HRB server failed to start", error);
  process.exitCode = 1;
});
