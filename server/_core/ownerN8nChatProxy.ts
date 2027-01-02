import express, { type Express, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import {
  createHmac,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createContext } from "./context";
import { registerOwnerConnectionProbe } from "./ownerConnectionProbe";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { eliasOwnerLink } from "./eliasOwnerLink.ts";
import {
  assertExternalTextAllowed,
  assertOwnerChatTextAllowed,
  ownerChatOptedIn,
} from "./privacyGate";

function configuration() {
  const raw = process.env.HRB_OWNER_CHAT_N8N_URL?.trim();
  const key = process.env.HRB_OWNER_CHAT_SIGNING_KEY?.trim();
  if (
    key ||
    process.env.HRB_OWNER_CHAT_EXTERNAL_PROCESSING_ENABLED !== undefined
  ) {
    if (
      !key ||
      !raw ||
      !ownerChatOptedIn() ||
      !/^https:\/\/hrb-smart-business-house\.app\.n8n\.cloud\/webhook\/madar-owner-chat-v2-[a-f0-9]{32}$/.test(
        raw
      )
    )
      return null;
    try {
      const material = Buffer.from(key, "base64");
      const signingKey = createPrivateKey({
        key: material,
        type: "pkcs8",
        format: "der",
      });
      if (signingKey.asymmetricKeyType !== "ed25519") return null;
      const sessionKey = Buffer.from(
        hkdfSync("sha256", material, "hrb-owner-v2", "chat-session", 32)
      );
      return {
        url: new URL(raw),
        signingKey,
        sessionKey,
        streaming: false as const,
      } as const;
    } catch {
      return null;
    }
  }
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

function signedBody(message: object, signingKey: ReturnType<typeof createPrivateKey>) {
  const signed = JSON.stringify({
    purpose: "hrb.it.com/owner/elias/2",
    at: Date.now(),
    nonce: randomBytes(16).toString("hex"),
    message,
  });
  return JSON.stringify({
    signed,
    signature: sign(null, Buffer.from(signed), signingKey).toString("base64url"),
  });
}

function ownerReply(reply: unknown) {
  const item = Array.isArray(reply) && reply.length === 1 ? reply[0] : reply;
  if (
    !item ||
    item.bridge !== "HRB_OWNER_ELIAS_V1" ||
    typeof item.output !== "string" ||
    !item.output.trim() ||
    item.output.length > 20000 ||
    typeof item.receipt !== "string" ||
    !/^[1-9][0-9]{0,19}$/.test(item.receipt)
  ) return null;
  return { output: item.output, receipt: item.receipt, bridge: item.bridge };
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
        if ("signingKey" in config && config.signingKey)
          assertOwnerChatTextAllowed(chatInput, true);
        else assertExternalTextAllowed(chatInput, true);
      } catch {
        return void res.status(400).json({
          error: "CHAT_TEXT_NOT_ALLOWED",
          message: "أزل البيانات الشخصية أو الحساسة من الرسالة.",
        });
      }
      // Never trust browser identity, workflow/model selection, or extra history.
      const sessionId = createHmac(
        "sha256",
        config.sessionKey ?? config.secret!
      )
        .update(JSON.stringify([user.id, body.sessionId]))
        .digest("hex");
      const message = {
        action,
        sessionId,
        ...(action === "sendMessage" ? { chatInput } : {}),
        metadata: { hrbSurface: "PLATFORM_OWNER" },
      };
      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: config.streaming ? "text/plain" : "application/json",
      };
      let requestBody: string;
      if (config.signingKey) {
        requestBody = signedBody(message, config.signingKey);
      } else {
        headers["x-hrb-chat-secret"] = config.secret!;
        requestBody = JSON.stringify(message);
      }
      const upstream = await fetch(config.url, {
        method: "POST",
        redirect: "error",
        headers,
        body: requestBody,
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
      if (config.signingKey) {
        if (!/^application\/json(?:;|$)/i.test(contentType)) {
          await upstream.body.cancel();
          return void res
            .status(502)
            .json({ error: "OWNER_CHAT_UPSTREAM_UNAVAILABLE" });
        }
        const reply = await upstream.json();
        if (action === "loadPreviousSession")
          return void res.json({ data: [] });
        const item = ownerReply(reply);
        if (!item) {
          return void res
            .status(502)
            .json({ error: "OWNER_CHAT_UPSTREAM_UNAVAILABLE" });
        }
        return void res.json(item);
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
  router.use("/verify", express.json({ limit: "1kb" }));
  registerOwnerConnectionProbe(router, async (prompt, challenge, signal) => {
    const config = configuration();
    if (!config?.signingKey) return { code: "NOT_CONFIGURED" };
    const body = signedBody({
      action: "sendMessage",
      sessionId: randomBytes(32).toString("hex"),
      chatInput: prompt,
      metadata: { hrbSurface: "PLATFORM_OWNER" },
    }, config.signingKey);
    const response = await fetch(config.url, {
      method: "POST", redirect: "error", signal, body,
      headers: { "content-type": "application/json", accept: "application/json" },
    });
    if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      if (response.status === 429) return { code: "RATE_LIMITED" };
      if ([401, 403].includes(response.status)) return { code: "AUTH_FAILED" };
      return { code: "UNAVAILABLE" };
    }
    const item = ownerReply(await response.json());
    return item && item.output.trim() === challenge
      ? { code: "VERIFIED", receipt: item.receipt }
      : { code: "UNVERIFIED" };
  });
  app.use("/api/owner/chat", router);
}
