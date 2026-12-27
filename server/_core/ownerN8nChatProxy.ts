import express, { type Express, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createContext } from "./context";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { eliasOwnerLink } from "./eliasOwnerLink.ts";
import { assertExternalTextAllowed } from "./privacyGate";

function configuration() {
  const raw = process.env.HRB_OWNER_CHAT_N8N_URL?.trim();
  const secret = process.env.HRB_OWNER_CHAT_PROXY_SECRET?.trim();
  if (
    !raw ||
    !secret ||
    process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true"
  )
    return null;
  try {
    const url = new URL(raw);
    const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
      return null;
    if (url.username || url.password || url.hash || url.search) return null;
    return {
      url,
      secret,
      streaming: process.env.HRB_OWNER_CHAT_STREAMING_ENABLED === "true",
    };
  } catch {
    return null;
  }
}

async function owner(req: Request, res: Response) {
  // This browser endpoint follows the platform's cookie-session boundary.
  delete req.headers.authorization;
  const ctx = await createContext({ req, res });
  return ctx.user && isPlatformOwnerIdentity(ctx.user) ? ctx.user : null;
}

export function registerOwnerN8nChatProxyRoutes(app: Express) {
  const router = express.Router();
  router.use(cookieParser());
  router.use((_req, res, next) => {
    res.setHeader("cache-control", "no-store");
    next();
  });
  router.get("/status", async (req, res) => {
    try {
      if (!(await owner(req, res)))
        return void res.status(403).json({ error: "PLATFORM_OWNER_ONLY" });
      const config = configuration();
      res.json({
        ...eliasOwnerLink(process.env.HRB_OWNER_ELIAS_URL),
        configured: Boolean(config),
        streaming: config?.streaming ?? false,
      });
    } catch {
      res.status(503).json({ error: "OWNER_CHAT_UNAVAILABLE" });
    }
  });
  router.post("/", express.json({ limit: "32kb" }), async (req, res) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);
    const disconnect = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on("close", disconnect);
    try {
      const user = await owner(req, res);
      if (!user)
        return void res.status(403).json({ error: "PLATFORM_OWNER_ONLY" });
      if (
        req.headers.origin !== "https://hrb.it.com" ||
        !req.is("application/json")
      ) {
        return void res.status(403).json({ error: "INVALID_CHAT_ORIGIN" });
      }
      const config = configuration();
      if (!config)
        return void res
          .status(503)
          .json({ error: "OWNER_CHAT_NOT_CONFIGURED" });
      const body = req.body;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return void res.status(400).json({ error: "INVALID_CHAT_REQUEST" });
      }
      // @n8n/chat sends action in JSON, including loadPreviousSession.
      const action = body.action;
      if (action !== "sendMessage" && action !== "loadPreviousSession") {
        return void res.status(400).json({ error: "INVALID_CHAT_ACTION" });
      }
      if (
        typeof body.sessionId !== "string" ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(body.sessionId)
      ) {
        return void res.status(400).json({ error: "INVALID_CHAT_SESSION" });
      }
      if (body.metadata?.externalProcessingApproved !== true) {
        return void res
          .status(403)
          .json({ error: "CHAT_PROCESSING_CONSENT_REQUIRED" });
      }
      const chatInput =
        action === "sendMessage" && typeof body.chatInput === "string"
          ? body.chatInput.trim()
          : "";
      if (action === "sendMessage" && (!chatInput || chatInput.length > 8000)) {
        return void res.status(400).json({ error: "INVALID_CHAT_INPUT" });
      }
      try {
        assertExternalTextAllowed(chatInput, true);
      } catch {
        return void res
          .status(400)
          .json({
            error: "CHAT_TEXT_NOT_ALLOWED",
            message: "أزل البيانات الشخصية أو الحساسة من الرسالة.",
          });
      }
      // Never trust browser identity, workflow/model selection, or extra history.
      // The secret stays in the authentication header, outside model metadata.
      const sessionId = createHmac("sha256", config.secret)
        .update(JSON.stringify([user.id, body.sessionId]))
        .digest("hex");
      const upstream = await fetch(config.url, {
        method: "POST",
        redirect: "error",
        headers: {
          "content-type": "application/json",
          accept: config.streaming ? "text/plain" : "application/json",
          "x-hrb-chat-secret": config.secret,
        },
        body: JSON.stringify({
          action,
          sessionId,
          ...(action === "sendMessage" ? { chatInput } : {}),
          metadata: { hrbSurface: "PLATFORM_OWNER" },
        }),
        signal: controller.signal,
      });
      const contentType = upstream.headers.get("content-type") ?? "";
      if (
        !upstream.ok ||
        !upstream.body ||
        !/^(application\/json|text\/plain|text\/event-stream)(?:;|$)/i.test(
          contentType
        )
      ) {
        await upstream.body?.cancel();
        return void res
          .status(502)
          .json({ error: "OWNER_CHAT_UPSTREAM_UNAVAILABLE" });
      }
      res.status(200).setHeader("content-type", contentType);
      res.setHeader("x-accel-buffering", "no");
      res.flushHeaders();
      await pipeline(Readable.fromWeb(upstream.body as any), res);
    } catch {
      if (!res.headersSent)
        res.status(502).json({ error: "OWNER_CHAT_UPSTREAM_UNAVAILABLE" });
      else res.end();
    } finally {
      clearTimeout(timeout);
      res.off("close", disconnect);
    }
  });
  app.use("/api/owner/chat", router);
}
