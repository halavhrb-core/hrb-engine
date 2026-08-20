import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import cookieParser from "cookie-parser";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
// Recovered from main: object-storage proxy, HRB auth router, integrations router.
import { registerStorageProxy } from "./storageProxy";
import { authRouter } from "../auth/router";
import { integrationsRouter } from "../integrations/router";
// Recovered from the phase3 line: Microsoft OAuth HTTP routes, owner password
// login, release/version endpoint, and the sanitising error middleware.
import { registerMicrosoftOAuthRoutes } from "./microsoftOAuth";
import { registerPasswordLoginRoutes } from "./passwordLoginRoutes";
import { registerReleaseRoutes } from "./release";
import { registerSmartEdgeRoutes } from "../smartEdge/routes";
import { generateCorrelationId, hrbErrorMiddleware, sanitizeError } from "./errorHandler";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.use(cookieParser());

  registerStorageProxy(app);
  registerReleaseRoutes(app);
  registerSmartEdgeRoutes(app);
  registerOAuthRoutes(app);
  registerMicrosoftOAuthRoutes(app);
  // Mounted alongside the providers so reaching the platform never depends
  // solely on an external identity service the platform does not control.
  registerPasswordLoginRoutes(app);

  // HRB Auth API (OAuth callbacks, OTP, sessions, RBAC)
  app.use("/api/auth", authRouter);

  // Integrations status API
  app.use("/api/integrations", integrationsRouter);

  // Bearer tokens are not an accepted production credential for tRPC: sessions
  // are cookie-bound so a leaked header cannot stand in for an admitted tenant.
  app.use("/api/trpc", (req, _res, next) => {
    if (process.env.NODE_ENV === "production" && process.env.HRB_ALLOW_BEARER_AUTH !== "true") {
      delete req.headers.authorization;
    }
    next();
  });

  // tRPC API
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
    })
  );

  app.use(hrbErrorMiddleware);

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = Number.parseInt(process.env.PORT || "3000", 10);
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`HRB server listening on http://localhost:${port}/`);
  });
}

startServer().catch(error => {
  console.error("HRB server failed to start", error);
  process.exitCode = 1;
});
