import express from "express";
import cookieParser from "cookie-parser";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { COOKIE_NAME } from "@shared/const";
import { createContext } from "../_core/context";
import { authRouter } from "../auth/router";
import { registerGoogleSignupRoutes } from "../_core/googleSignupRoutes";
import { registerMicrosoftOAuthRoutes } from "../_core/microsoftOAuth";
import { registerPasswordLoginRoutes } from "../_core/passwordLoginRoutes";
import { registerSubscriptionSignupRoutes } from "../_core/subscriptionSignupRoutes";
import { onboardingRouter } from "./router";
import { onboardingSessionBoundary } from "./sessionBoundary";
import { registerOnboardingJourneyTelemetry } from "./journeyTelemetryHttp";

const restRoutes = new Set([
  "GET /api/auth/providers", "GET /api/auth/methods",
  "GET /api/auth/oauth/google", "GET /api/auth/oauth/microsoft",
  "GET /api/auth/signup/oauth/google", "GET /api/auth/callback/google",
  "GET /api/auth/microsoft/callback", "GET /api/subscription/policy",
  "GET /api/subscription/status", "POST /api/auth/subscription/start",
  "POST /api/auth/subscription/verify", "POST /api/auth/login",
  "POST /api/auth/request-otp", "POST /api/auth/verify-otp",
  "POST /api/auth/forgot-password", "POST /api/auth/reset-password",
  "POST /api/auth/refresh", "POST /api/auth/logout",
  "GET /api/auth/sessions", "POST /api/auth/sessions/revoke",
  "POST /api/auth/logout-all",
  "GET /api/onboarding/journey-events", "POST /api/onboarding/journey-events",
]);

export function createOnboardingApp(sourceSha: string, publicOrigin?: string) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  app.get("/api/version", (_req, res) => res.json({
    service: "hrb-phase1-onboarding", commit: sourceSha,
    scope: "REGISTRATION_AND_INITIAL_SETUP",
    sessionScope: "ONBOARDING_PREVIEW_COOKIE_ONLY",
    sessionKeyScope: "DEDICATED_ONBOARDING_SECRET",
    productionAccepted: false,
  }));
  app.use("/api", (req, res, next) => {
    if (req.path === "/trpc" || req.path.startsWith("/trpc/")) return next();
    if (restRoutes.has(`${req.method} /api${req.path}`)) return next();
    res.status(404).json({ error: "OUTSIDE_ONBOARDING_SCOPE" });
  });
  // Origin checks run before auth or body parsing. No wildcard CORS, proxy trust,
  // forged identity, production worker or operational webhook is installed.
  app.use("/api", (req, res, next) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
    const origin = req.get("origin");
    if (origin && origin !== (publicOrigin || `${req.protocol}://${req.get("host")}`)) {
      res.status(403).json({ error: "CROSS_ORIGIN_WRITE_DENIED" }); return;
    }
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  app.use(express.urlencoded({ extended: false, limit: "16kb" }));
  app.use(cookieParser());
  app.use("/api", onboardingSessionBoundary(COOKIE_NAME));
  registerGoogleSignupRoutes(app);
  registerMicrosoftOAuthRoutes(app);
  registerPasswordLoginRoutes(app);
  registerSubscriptionSignupRoutes(app);
  app.use("/api/auth", authRouter);
  registerOnboardingJourneyTelemetry(app);
  app.use("/api/trpc", createExpressMiddleware({ router: onboardingRouter, createContext }));
  app.use("/api", (_req, res) => res.status(404).json({ error: "NOT_FOUND" }));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = (error as { status?: number }).status;
    res.status(status === 413 ? 413 : 400).json({ error: "INVALID_REQUEST" });
  });
  return app;
}
