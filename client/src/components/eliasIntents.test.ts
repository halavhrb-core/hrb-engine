import { afterEach, describe, expect, it, vi } from "vitest";
import { channelTarget, connectService, ownerIntent, verifyChannel } from "./eliasIntents";

afterEach(() => vi.unstubAllGlobals());
const signal = () => new AbortController().signal;
const post = (body: unknown, status = 200) => {
  const send = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", send);
  return send;
};

describe("Elias direct actions", () => {
  it("recognises exact provider links only and never starts a request on arrival", () => {
    const send = post({});
    for (const provider of ["gemini", "n8n"])
      expect(channelTarget("?connect=" + provider)).toBe(provider);
    for (const query of ["", "?connect=n8n&connect=n8n", "?connect=gemini.evil", "?connect=https://example.invalid"])
      expect(channelTarget(query)).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });
  it("selects channels and tools in Arabic without executing anything", () => {
    const send = post({});
    expect(ownerIntent("اربط حمني وn8n")).toMatchObject({ n8n: true, gemini: true, accounts: [] });
    expect(ownerIntent("فعّل جيميني من جوجل وإن ٨ إن")).toMatchObject({ n8n: true, gemini: true, accounts: [] });
    expect(ownerIntent("استدع وكيل البرمجة وابنِ تطبيقًا")).toMatchObject({ build: true, agents: true, execute: true });
    expect(ownerIntent("اربط خرائط Google").accounts).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });
  it("suppresses provider and execution suggestions when consent is declined", () => {
    for (const value of ["لا تربط Gmail", "جيميني بدون تفعيل", "إلغاء الربط مع n8n", "لا تنفذ بناء", "do not connect Google"]) {
      expect(ownerIntent(value)).toMatchObject({ gemini: false, n8n: false, link: false, execute: false, accounts: [] });
    }
  });
  it("does not confuse sign-in with mail and file grants or OneDrive with Google Drive", () => {
    expect(ownerIntent("افتح Gmail")).toMatchObject({ login: true, link: false });
    expect(ownerIntent("ربط جيميل ودرايف").accounts.map(x => x.label)).toEqual(["Gmail","Drive"]);
    expect(ownerIntent("ربط OneDrive").accounts).toEqual([{ provider: "microsoft", service: "files", label: "OneDrive" }]);
    expect(ownerIntent("ربط ون درايف").accounts[0]?.provider).toBe("microsoft");
  });
  it("accepts verified per-provider results with a strict n8n receipt and sends no conversation", async () => {
    for (const provider of ["gemini", "n8n"] as const) {
      const send = post({ provider, ok: true, code: "VERIFIED", receipt: provider === "n8n" ? "82" : undefined });
      expect((await verifyChannel(provider, signal())).ok).toBe(true);
      expect(send).toHaveBeenCalledWith("/api/owner/chat/verify", expect.objectContaining({
        method: "POST", credentials: "same-origin", redirect: "error", mode: "same-origin",
        body: JSON.stringify({ provider, externalProcessingApproved: true }),
      }));
    }
  });
  it("rejects a reply for a different provider, a fake receipt and a denial", async () => {
    const ok = { ok: true, provider: "n8n", code: "VERIFIED", receipt: "42" };
    for (const patch of [{ receipt: undefined }, { receipt: "123x" }, { receipt: 7 }, { provider: "gemini" }, { ok: false }, { code: "NOT_CONFIGURED" }]) {
      post({ ...ok, ...patch });
      expect((await verifyChannel("n8n", signal())).ok).toBe(false);
    }
    post(ok, 403);
    await expect(verifyChannel("n8n", signal())).rejects.toThrow("owner");
  });
  it("reuses the saved grant and never widens it or renews access automatically", async () => {
    const send = post({ state: "connected", email: "test@example.invalid", version: "485b086d-4c86-4261-afb0-69c13e67cc29", services: ["mail"] });
    expect((await connectService("google", "mail", signal())).state).toBe("connected");
    expect((await connectService("google", "files", signal())).state).toBe("review");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith("/api/auth/owner/connections/google", expect.objectContaining({ body: '{"action":"status"}' }));
  });
  it("requests just the named scope, refusing any untrusted consent destination", async () => {
    const send = post({ url: "https://example.invalid/" });
    send.mockResolvedValueOnce(Response.json({ state: "disconnected" }));
    await expect(connectService("microsoft", "mail", signal())).rejects.toThrow();
    expect(send).toHaveBeenLastCalledWith("/api/auth/owner/connections/microsoft", expect.objectContaining({
      body: JSON.stringify({ action: "connect", services: ["mail"] }),
    }));
  });
});
