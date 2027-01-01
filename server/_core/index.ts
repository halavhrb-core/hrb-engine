import "dotenv/config";
import { startEvidenceWorker } from "../evidence/worker";
import express from "express";
import { businessBoundary, assertBusinessServer } from "./businessBoundary";
import { createServer } from "http";
import net from "net";
import cookieParser from "cookie-parser";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOwnerN8nChatProxyRoutes } from "./ownerN8nChatProxy";
import { registerOAuthRoutes } from "./oauth";
import { authRouter } from "../auth/router";
import { integrationsRouter } from "../integrations/router";
import { registerGoogleSignupRoutes } from "./googleSignupRoutes";
import { registerOwnerConnections } from "../auth/ownerConnections";
import { registerEliasGoogleLink } from "../auth/eliasGoogleLink";
import { registerMicrosoftOAuthRoutes } from "./microsoftOAuth";
import { registerPasswordLoginRoutes } from "./passwordLoginRoutes";
import { registerSubscriptionSignupRoutes } from "./subscriptionSignupRoutes";
import { registerReleaseRoutes } from "./release";
import { registerSmartEdgeRoutes } from "../smartEdge/routes";
import { registerRetailPartnerRoutes } from "../retailPartnerApi";
import { registerDynamicActionRoutes } from "../dynamicActions/routes";
import { registerAutomationTaskRoutes } from "../automationTasks/routes";
import { registerLoyaltyRoutes } from "../loyalty/routes";
import { registerWhatsAppWebhook } from "../integrations/whatsappWebhook";
import { registerSubscriptionsVaultWebhook } from "../services/subscriptions-vault/webhookRoute";
import {
  generateCorrelationId,
  hrbErrorMiddleware,
  sanitizeError,
} from "./errorHandler";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { hrbObservabilityMiddleware } from "./observability";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(port, () => server.close(() => resolve(true)));
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) return port;
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  if (process.env.NODE_ENV === "production") assertBusinessServer(process.env);
  const app = express();
  const server = createServer(app);

  // Establish one W3C-compatible trace/correlation context before every API,
  // webhook and UI route without reading or buffering the request body.
  app.use(hrbObservabilityMiddleware);
  app.use(businessBoundary);

  // Partner/developer requests get their own 256 KB parser inside this router.
  // Mount it before the platform-wide 50 MB parser so oversized partner JSON is
  // rejected before materialization and can never borrow the upload allowance.
  registerRetailPartnerRoutes(app);
  registerWhatsAppWebhook(app);
  registerSubscriptionsVaultWebhook(app);
  registerOwnerN8nChatProxyRoutes(app);

  app.use("/api/auth/google", express.json({ limit: "16kb" }));
  app.use("/api/auth/owner/connections", express.json({ limit: "4kb" }));
  app.use("/api/auth/owner/google/link", express.json({ limit: "4kb" }));
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.use(cookieParser());

  registerDynamicActionRoutes(app);
  registerAutomationTaskRoutes(app);
  registerLoyaltyRoutes(app);
  registerReleaseRoutes(app);
  registerSmartEdgeRoutes(app);
  registerOAuthRoutes(app);
  registerOwnerConnections(app);
  // Only an explicitly provisioned legacy installation may serve the paired endpoint.
  if (!process.env.HRB_OWNER_GOOGLE_CLIENT_SECRET?.trim() && process.env.HRB_ELIAS_GOOGLE_CLIENT_SECRET?.trim())
    registerEliasGoogleLink(app);
  // Google registration reuses the already-registered Google callback URI and
  // must run before the generic auth router so it can consume only signed
  // signup transactions while passing ordinary Google logins through.
  registerGoogleSignupRoutes(app);
  registerMicrosoftOAuthRoutes(app);
  registerPasswordLoginRoutes(app);
  registerSubscriptionSignupRoutes(app);

  app.use("/api/auth", authRouter);
  app.use("/api/integrations", integrationsRouter);

  // Bearer tokens remain forbidden as a substitute for a user tRPC session.
  // HRB partner keys are accepted only by the dedicated router mounted above.
  app.use("/api/trpc", (req, _res, next) => {
    if (
      process.env.NODE_ENV === "production" &&
      process.env.HRB_ALLOW_BEARER_AUTH !== "true"
    ) {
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
        const hasSql =
          /select|insert|update|delete|from|where|table|column|relation|pg_/i.test(
            error.message ?? "",
          );
        if (hasSql) error.message = `خطأ في قاعدة البيانات [${correlationId}]`;
      },
    }),
  );

  app.use(hrbErrorMiddleware);

  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = Number.parseInt(process.env.PORT || "3000", 10);
  const port = await findAvailablePort(preferredPort);
  if (port !== preferredPort) console.log(`Port ${preferredPort} is busy, using port ${port} instead`);

  server.listen(port, () => {
    console.log(`HRB server listening on http://localhost:${port}/`);
    const stopEvidenceWorker = startEvidenceWorker();
    server.once("close", stopEvidenceWorker);
  });
}

startServer().catch((error) => {
  const correlationId = generateCorrelationId();
  sanitizeError(error, correlationId);
  console.error(`HRB server failed to start [${correlationId}]`);
  process.exitCode = 1;
});

