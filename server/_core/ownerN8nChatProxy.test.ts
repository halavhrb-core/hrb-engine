import { generateKeyPairSync, verify } from "node:crypto";
import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const context = vi.hoisted(() => ({ user: null as any, headers: {} as any }));
vi.mock("./context", () => ({
  createContext: vi.fn(async ({ req }: any) => {
    context.headers = req.headers;
    return { user: context.user };
  }),
}));
vi.mock("./sdk", () => ({
  sdk: { authenticateRequest: async (req: any) => {
    context.headers = req.headers;
    return context.user;
  } },
}));
vi.mock("../auth/googleIdentity", () => ({ identityClientId: () => "" }));
const audit = vi.hoisted(() => vi.fn());
vi.mock("../auth/auditRecorder", () => ({ recordAuditEvent: audit }));
import { registerOwnerN8nChatProxyRoutes } from "./ownerN8nChatProxy";

const httpFetch = globalThis.fetch;
let server: Server;
let base: string;
let upstream: ReturnType<typeof vi.fn>;
const payload = {
  action: "sendMessage",
  sessionId: "synthetic-session",
  chatInput: "Explain task planning",
  metadata: { externalProcessingApproved: true },
};

beforeEach(async () => {
  vi.stubEnv("HRB_OWNER_ELIAS_URL", "");
  vi.stubEnv("HRB_OWNER_CHAT_EXTERNAL_PROCESSING_ENABLED", undefined);
  vi.stubEnv("HRB_OWNER_CHAT_SIGNING_KEY", undefined);
  vi.stubEnv("PLATFORM_OWNER_USER_IDS", "42,43");
  vi.stubEnv("HRB_OWNER_CHAT_N8N_URL", "https://n8n.example.test/webhook/chat");
  vi.stubEnv("HRB_OWNER_CHAT_PROXY_SECRET", "synthetic-test-secret");
  vi.stubEnv("HRB_OWNER_CHAT_STREAMING_ENABLED", "false");
  vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "true");
  context.user = { id: 42, role: "admin" };
  upstream = vi.fn(
    async () =>
      new Response('{"output":"Synthetic reply"}', {
        headers: { "content-type": "application/json" },
      })
  );
  vi.stubGlobal("fetch", upstream);
  const app = express();
  registerOwnerN8nChatProxyRoutes(app);
  app.use(express.json({ limit: "50mb" }));
  server = await new Promise<Server>(resolve => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const address = server.address() as { port: number };
  base = `http://127.0.0.1:${address.port}/api/owner/chat`;
});

afterEach(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close(error => (error ? reject(error) : resolve()))
  );
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function send(body: unknown = payload, origin = "https://hrb.it.com") {
  return httpFetch(base, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}
function forwarded() {
  return JSON.parse(upstream.mock.calls[0][1].body);
}

describe("owner n8n chat HTTP boundary", () => {
  it.each([null, { id: 9, role: "admin" }, { id: 42, role: "user" }])(
    "denies non-owner identity %j",
    async user => {
      context.user = user;
      expect((await send()).status).toBe(403);
      expect(upstream).not.toHaveBeenCalled();
      expect((await httpFetch(base + "/status")).status).toBe(403);
    }
  );

  it("does not accept bearer authentication or expose configuration secrets", async () => {
    const result = await httpFetch(base + "/status", {
      headers: { authorization: "Bearer synthetic" },
    });
    expect(await result.json()).toEqual({ configured: true, streaming: false });
    expect(context.headers.authorization).toBeUndefined();
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([
    "https://example.app.n8n.cloud/projects/DemoProject/agents/TestAgent",
    "https://example.app.n8n.cloud/assistant/agents/TestAgent",
  ])(
    "returns only the owner's native chat, independently of the team proxy (%s)",
    async url => {
      const nativeChat =
        "https://example.app.n8n.cloud/assistant/agents/TestAgent";
      vi.stubEnv("HRB_OWNER_ELIAS_URL", url);
      vi.stubEnv("HRB_OWNER_CHAT_N8N_URL", "");
      const result = await httpFetch(
        base + "/status?eliasUrl=https://untrusted.example"
      );
      expect(result.headers.get("cache-control")).toContain("no-store");
      expect(await result.json()).toEqual({
        eliasUrl: nativeChat,
        configured: false,
        streaming: false,
      });
      context.user = { id: 9, role: "admin" };
      const forbidden = await httpFetch(base + "/status");
      expect(forbidden.status).toBe(403);
      expect(await forbidden.json()).toEqual({ error: "PLATFORM_OWNER_ONLY" });
      expect(upstream).not.toHaveBeenCalled();
    }
  );

  it("omits an invalid private destination without breaking the separate team chat", async () => {
    vi.stubEnv(
      "HRB_OWNER_ELIAS_URL",
      "https://example.app.n8n.cloud/assistant/agents/TestAgent?secret=test"
    );
    const result = await httpFetch(base + "/status");
    expect(await result.json()).toEqual({ configured: true, streaming: false });
    expect(upstream).not.toHaveBeenCalled();
  });

  it("reports missing configuration without contacting n8n", async () => {
    vi.stubEnv("HRB_OWNER_CHAT_N8N_URL", "");
    expect(await (await httpFetch(base + "/status")).json()).toEqual({
      configured: false,
      streaming: false,
    });
    expect((await send()).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("relays a reply and only sends approved fields", async () => {
    const result = await send({
      ...payload,
      workflowId: "attacker",
      messages: ["private"],
      metadata: {
        ...payload.metadata,
        hrbUserId: "9",
        hrbProxySecret: "forged",
      },
    });
    expect(await result.json()).toEqual({ output: "Synthetic reply" });
    const body = forwarded();
    expect(body).toEqual({
      action: "sendMessage",
      sessionId: expect.stringMatching(/^[a-f0-9]{64}$/),
      chatInput: payload.chatInput,
      metadata: { hrbSurface: "PLATFORM_OWNER" },
    });
    expect(JSON.stringify(body)).not.toContain("synthetic-test-secret");
    expect(upstream.mock.calls[0][1].headers["x-hrb-chat-secret"]).toBe(
      "synthetic-test-secret"
    );
    expect(upstream.mock.calls[0][1].redirect).toBe("error");
  });

  it("restores history using the library's body action without chatInput", async () => {
    await send({
      action: "loadPreviousSession",
      sessionId: payload.sessionId,
      metadata: payload.metadata,
    });
    expect(forwarded().action).toBe("loadPreviousSession");
    expect(forwarded()).not.toHaveProperty("chatInput");
  });

  it("keeps a stable session per owner and isolates different owners", async () => {
    await send();
    const first = forwarded().sessionId;
    upstream.mockClear();
    await send({
      action: "loadPreviousSession",
      sessionId: payload.sessionId,
      metadata: payload.metadata,
    });
    expect(forwarded().sessionId).toBe(first);
    upstream.mockClear();
    context.user = { id: 43, role: "admin" };
    await send();
    expect(forwarded().sessionId).not.toBe(first);
  });

  it("rejects cross-origin requests", async () => {
    expect((await send(payload, "https://foreign.example")).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([
    { ...payload, action: "deleteSession" },
    { ...payload, sessionId: "" },
    { ...payload, chatInput: "" },
    { ...payload, chatInput: "x".repeat(8001) },
    { ...payload, chatInput: "person@example.test" },
  ])("rejects invalid or sensitive input", async body => {
    expect((await send(body)).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("requires explicit processing consent and keeps the existing external gate", async () => {
    expect((await send({ ...payload, metadata: {} })).status).toBe(403);
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "false");
    expect((await send()).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects oversized bodies before the general upload parser", async () => {
    expect((await send({ ...payload, extra: "x".repeat(40000) })).status).toBe(
      413
    );
    expect(upstream).not.toHaveBeenCalled();
  });

  it("does not relay upstream errors or HTML login pages", async () => {
    upstream.mockResolvedValueOnce(
      new Response("secret diagnostic", { status: 500 })
    );
    expect(await (await send()).json()).toEqual({
      error: "OWNER_CHAT_UPSTREAM_UNAVAILABLE",
    });
    upstream.mockResolvedValueOnce(
      new Response("<html>login</html>", {
        headers: { "content-type": "text/html" },
      })
    );
    expect((await send()).status).toBe(502);
  });

  it("passes verified streaming bytes without buffering them as JSON", async () => {
    vi.stubEnv("HRB_OWNER_CHAT_STREAMING_ENABLED", "true");
    const events = '{"type":"item","content":"hello"}\n{"type":"end"}\n';
    upstream.mockResolvedValueOnce(
      new Response(events, {
        headers: { "content-type": "text/plain; charset=utf-8" },
      })
    );
    const result = await send();
    expect(await result.text()).toBe(events);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(upstream.mock.calls[0][1].headers.accept).toBe("text/plain");
  });
});

describe("dedicated owner delivery", () => {
  const keys = generateKeyPairSync("ed25519");
  const dest =
    "https://hrb-smart-business-house.app.n8n.cloud/webhook/madar-owner-chat-v2-" +
    "e".repeat(32);
  const result = {
    output: "Synthetic answer",
    bridge: "HRB_OWNER_ELIAS_V1",
    receipt: "12891",
  };
  beforeEach(() => {
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", undefined);
    vi.stubEnv("HRB_OWNER_CHAT_EXTERNAL_PROCESSING_ENABLED", "true");
    vi.stubEnv(
      "HRB_OWNER_CHAT_SIGNING_KEY",
      keys.privateKey
        .export({ type: "pkcs8", format: "der" })
        .toString("base64")
    );
    vi.stubEnv("HRB_OWNER_CHAT_N8N_URL", dest);
    upstream.mockImplementation(async () =>
      Response.json([{ ...result, internal: "DO NOT FORWARD" }])
    );
  });
  it("signs a single server-selected message without any credential in headers or payload", async () => {
    expect(
      await (
        await send({ ...payload, userId: "arbitrary", history: "ignored" })
      ).json()
    ).toEqual(result);
    const request = forwarded();
    const { signed, signature } = request;
    expect(
      verify(
        null,
        Buffer.from(signed),
        keys.publicKey,
        Buffer.from(signature, "base64url")
      )
    ).toBe(true);
    expect(
      upstream.mock.calls[0][1].headers["x-hrb-chat-secret"]
    ).toBeUndefined();
    expect(upstream.mock.calls[0][0].href).toBe(dest);
    const envelope = JSON.parse(signed);
    expect(envelope.purpose).toBe("hrb.it.com/owner/elias/2");
    expect(envelope.message).toEqual({
      action: "sendMessage",
      sessionId: expect.stringMatching(/^[a-f0-9]{64}$/),
      chatInput: payload.chatInput,
      metadata: { hrbSurface: "PLATFORM_OWNER" },
    });
    expect(Math.abs(Date.now() - envelope.at)).toBeLessThan(5000);
    expect(envelope.nonce).toMatch(/^[a-f0-9]{32}$/);
    upstream.mockClear();
    await send();
    expect(JSON.parse(forwarded().signed).nonce).not.toBe(envelope.nonce);
    expect(JSON.parse(forwarded().signed).message.sessionId).toBe(
      envelope.message.sessionId
    );
    const { assertExternalTextAllowed } = await import("./privacyGate");
    expect(() => assertExternalTextAllowed("tenant", true)).toThrow();
  });
  it("respects consent, owner identity, secret screening and the global kill switch", async () => {
    expect((await send({ ...payload, metadata: {} })).status).toBe(403);
    for (const chatInput of [
      "person@example.test",
      "٠٥٥٥٥٥٥٥٥٥",
      "Bearer syntheticexample",
      "token: synthetic",
    ])
      expect((await send({ ...payload, chatInput })).status).toBe(400);
    context.user = null;
    expect((await send()).status).toBe(403);
    context.user = { id: 42, role: "admin" };
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "false");
    expect((await send()).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("never falls back to the legacy destination with an incomplete signing configuration", async () => {
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "true");
    for (const url of [
      dest + "?arg=1",
      dest.replace(".cloud/", ".cloud.example/"),
      dest.replace("https:", "http:"),
    ]) {
      vi.stubEnv("HRB_OWNER_CHAT_N8N_URL", url);
      expect((await send()).status).toBe(503);
    }
    vi.stubEnv("HRB_OWNER_CHAT_N8N_URL", dest);
    vi.stubEnv("HRB_OWNER_CHAT_SIGNING_KEY", "invalid");
    expect((await send()).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("refuses ambiguous or empty receipts", async () => {
    for (const value of [
      [result, result],
      { ...result, output: "" },
      { ...result, receipt: "0" },
      { output: "OK" },
    ]) {
      upstream.mockResolvedValueOnce(Response.json(value));
      expect((await send()).status).toBe(502);
    }
  });
});

describe("explicit one-call provider checks", () => {
  const keys = generateKeyPairSync("ed25519");
  const endpoint = "https://hrb-smart-business-house.app.n8n.cloud/webhook/madar-owner-chat-v2-" +
    "f".repeat(32);
  const actor = { id: 42, role: "admin", tenantId: "platform", status: "active" };
  const options = { provider: "gemini", externalProcessingApproved: true };
  const validBridge = { receipt: "521", bridge: "HRB_OWNER_ELIAS_V1" };
  function check(body = options, headers: Record<string, string> = {}, query = "") {
    return httpFetch(base + "/verify" + query, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://hrb.it.com", ...headers },
      body: JSON.stringify(body),
    });
  }
  function marker(prompt: string) {
    expect(prompt).toMatch(/^لا تستخدم أي أداة. أعد هذا النص وحده حرفيًا MADAR-ELIAS-[A-Z]{12}$/);
    return prompt.split(" ").at(-1);
  }
  beforeEach(() => {
    audit.mockClear();
    context.user = actor;
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    vi.stubEnv("HRB_APP_SCOPE", "business");
    vi.stubEnv("HRB_OWNER_CHAT_EXTERNAL_PROCESSING_ENABLED", "true");
    vi.stubEnv("HRB_OWNER_CHAT_N8N_URL", endpoint);
    vi.stubEnv("HRB_OWNER_CHAT_SIGNING_KEY", keys.privateKey
      .export({ type: "pkcs8", format: "der" }).toString("base64"));
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", undefined);
  });

  it("requires a Madar owner session and strips bearer credentials", async () => {
    for (const user of [null, { ...actor, tenantId: "other" }, { ...actor, isCron: true },
      { ...actor, id: 1 }, { ...actor, status: "disabled" }, { ...actor, role: "user" }]) {
      context.user = user;
      expect((await check(options, { authorization: "Bearer fixture" })).status).toBe(403);
      expect(context.headers.authorization).toBeUndefined();
    }
    context.user = actor;
    vi.stubEnv("HRB_APP_SCOPE", "office");
    expect((await check()).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("rejects cross-site, unauthorised, unbounded and unapproved requests", async () => {
    expect((await check(options, { origin: "https://untrusted.test" })).status).toBe(403);
    expect((await check(options, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await check(options, { "content-type": "text/plain" })).status).toBe(403);
    expect((await check({ ...options, externalProcessingApproved: false })).status).toBe(403);
    for (const body of [{ ...options, prompt: "private" }, { ...options, model: "untrusted" },
      { ...options, provider: "other" }, { ...options, url: "https://other.test" }]) {
      expect((await check(body)).status).toBe(400);
    }
    expect((await check(options, {}, "?a=1")).status).toBe(400);
    expect((await check({ ...options, provider: "x".repeat(1800) })).status).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("respects the owner processing opt-in, global kill switch and server credentials", async () => {
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "false");
    expect((await check()).status).toBe(503);
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "true");
    vi.stubEnv("HRB_OWNER_CHAT_EXTERNAL_PROCESSING_ENABLED", undefined);
    expect((await check()).status).toBe(503);
    vi.stubEnv("HRB_OWNER_CHAT_EXTERNAL_PROCESSING_ENABLED", "true");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("HRB_OWNER_CHAT_SIGNING_KEY", "");
    for (const provider of ["gemini", "n8n"]) {
      expect(await (await check({ ...options, provider })).json()).toEqual({
        ok: false, provider, code: "NOT_CONFIGURED",
      });
    }
    expect(upstream).not.toHaveBeenCalled();
  });
  it("proves a direct generation and a separate signed n8n round trip with a receipt", async () => {
    let first = "";
    upstream.mockImplementationOnce(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
      expect(init).toMatchObject({ redirect: "error", method: "POST", headers: { "x-goog-api-key": "synthetic-key" } });
      expect(init.signal).toBeInstanceOf(AbortSignal);
      const payload = JSON.parse(String(init.body));
      expect(Object.keys(payload).sort()).toEqual(["contents", "generationConfig"]);
      first = marker(payload.contents[0].parts[0].text)!;
      return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: first }] } }] });
    });
    const direct = await check();
    expect(direct.headers.get("cache-control")).toBe("no-store");
    expect(await direct.json()).toEqual({ ok: true, provider: "gemini", code: "VERIFIED" });
    expect((await check()).status).toBe(429);

    upstream.mockImplementationOnce(async (url: URL, init: RequestInit) => {
      expect(url.href).toBe(endpoint);
      expect(init.redirect).toBe("error");
      expect(init.signal).toBeInstanceOf(AbortSignal);
      const { signed, signature } = JSON.parse(String(init.body));
      expect(verify(null, Buffer.from(signed), keys.publicKey, Buffer.from(signature, "base64url"))).toBe(true);
      const { message, purpose } = JSON.parse(signed);
      expect(purpose).toBe("hrb.it.com/owner/elias/2");
      expect(message).toEqual({ action: "sendMessage", sessionId: expect.stringMatching(/^[a-f0-9]{64}$/),
        metadata: { hrbSurface: "PLATFORM_OWNER" }, chatInput: expect.any(String) });
      const output = marker(message.chatInput);
      expect(output).not.toBe(first);
      return Response.json([{ ...validBridge, output, extra: "private" }]);
    });
    const reply = await check({ ...options, provider: "n8n" });
    expect(await reply.json()).toEqual({ ok: true, provider: "n8n", code: "VERIFIED", receipt: "521" });
    expect(audit).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(audit.mock.calls)).not.toMatch(/MADAR-ELIAS|private|synthetic|https:/);
    expect(upstream).toHaveBeenCalledTimes(2);
  });
  it.each(["gemini", "n8n"])("refuses non-matching %s output without exposing history", async provider => {
    upstream.mockResolvedValueOnce(Response.json({
      ...validBridge, output: "private", candidates: [{ finishReason: "STOP", content: { parts: [{ text: "wrong" }] } }],
    }));
    expect(await (await check({ ...options, provider })).json()).toEqual({ provider, ok: false, code: "UNVERIFIED" });
  });
  it("rejects an exact echo without a valid n8n receipt", async () => {
    upstream.mockImplementationOnce(async (_: any, init: RequestInit) => {
      const message = JSON.parse(JSON.parse(String(init.body)).signed).message;
      return Response.json({ ...validBridge, output: marker(message.chatInput), receipt: "unverified" });
    });
    expect(await (await check({ ...options, provider: "n8n" })).json()).toMatchObject({ ok: false, code: "UNVERIFIED" });
  });
  it("returns only safe local failure codes for rejected credentials and timeouts", async () => {
    upstream.mockResolvedValueOnce(Response.json({ error: { message: "private" } }, { status: 403 }));
    expect(await (await check()).json()).toEqual({ ok: false, provider: "gemini", code: "ACCESS_DENIED" });
    upstream.mockRejectedValueOnce(new Error("private diagnostics"));
    expect(await (await check({ ...options, provider: "n8n" })).json()).toEqual({
      ok: false, provider: "n8n", code: "UNAVAILABLE",
    });
    expect(JSON.stringify(audit.mock.calls)).not.toMatch(/private/);
  });
});
