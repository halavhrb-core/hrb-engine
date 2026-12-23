import { afterEach, expect, it, vi } from "vitest";
import { authRouter } from "./router";

const stub = vi.hoisted(() => ({
  lookup: vi.fn(), update: vi.fn(), apple: vi.fn(), create: vi.fn(), revoke: vi.fn(),
}));
vi.mock("../db", () => ({
  getDb: async () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: stub.lookup }) }) }),
    update: stub.update,
  }),
}));
vi.mock("./sessions", () => ({ createSession: stub.create, revokeSession: stub.revoke }));
vi.mock("./oauth-adapters", () => ({ appleOAuth: { handleCallback: stub.apple } }));
vi.mock("../_core/sdk", () => ({ sdk: {} }));
vi.mock("./otp", () => ({}));
vi.mock("./phoneLogin", () => ({}));
vi.mock("./rbac", () => ({}));

async function invoke(path: string, provider?: string) {
  const handler = authRouter.stack.find(entry => entry.route?.path === path)?.route?.stack[0].handle;
  if (!handler) throw new Error("Missing auth route " + path);
  const req = {
    protocol: "https", headers: {}, params: { provider },
    query: { state: "test-state", code: "test-code" },
    cookies: provider ? { oauth_state: JSON.stringify({ provider, state: "test-state" }) } : {},
  };
  const res = { clearCookie: vi.fn(), cookie: vi.fn(), redirect: vi.fn(), sendStatus: vi.fn(), json: vi.fn() };
  await (handler as Function)(req, res);
  return res;
}

afterEach(() => vi.resetAllMocks());

it("clears all engine login cookies at their original paths even without a session", async () => {
  const res = await invoke("/logout");
  expect(res.json).toHaveBeenCalledWith({ success: true });
  expect(stub.revoke).not.toHaveBeenCalled();
  for (const [name, path] of [["app_session_id", "/"], ["hrb_session", "/"], ["hrb_refresh_token", "/api/auth"]]) {
    expect(res.clearCookie).toHaveBeenCalledWith(name, expect.objectContaining({ path, httpOnly: true, secure: true }));
  }
});

it.each(["/oauth/:provider", "/callback/:provider"])("excludes Microsoft from the generic %s route", async path => {
  const res = await invoke(path, "microsoft");
  expect(res.sendStatus).toHaveBeenCalledWith(404);
  expect(res.cookie).not.toHaveBeenCalled();
  expect(res.redirect).not.toHaveBeenCalled();
  expect(stub.create).not.toHaveBeenCalled();
});

it("cannot claim an existing account by an unbound Apple email", async () => {
  stub.apple.mockResolvedValue({ provider: "apple", providerId: "new-subject", email: "unit@example.invalid" });
  stub.lookup.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 3, oauthProvider: "microsoft" }]);
  const res = await invoke("/callback/:provider", "apple");
  expect(res.redirect).toHaveBeenCalledWith("/?auth_error=account_not_provisioned");
  expect(stub.lookup).toHaveBeenCalledExactlyOnceWith(2);
  expect(stub.update).not.toHaveBeenCalled();
  expect(stub.create).not.toHaveBeenCalled();
  expect(res.cookie).not.toHaveBeenCalled();
});
