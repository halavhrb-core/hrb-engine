// Only a local disposable PostgreSQL test DB. Temporary tables shadow all real relations.
// Run with HRB_ELIAS_TEST_DB (or a loopback DATABASE_URL with a *_test database).
import { once } from "node:events";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import express from "express";
import cookieParser from "cookie-parser";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { registerEliasGoogleLink } from "./eliasGoogleLink";

const fixture = vi.hoisted(() => ({ db: vi.fn(), audit: vi.fn(), authenticate: vi.fn() }));
vi.mock("../db", () => ({ getDb: fixture.db }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: fixture.audit }));
vi.mock("../_core/sdk", () => ({ sdk: { authenticateRequest: fixture.authenticate } }));
vi.mock("./googleIdentity", () => ({ identityClientId: () => "1234-owner.apps.googleusercontent.com" }));
const testDb = process.env.HRB_ELIAS_TEST_DB || process.env.DATABASE_URL || "";
const enabled = /^postgres(?:ql)?:\/\/(?:[^/\s@]+@)?(?:localhost|127\.0\.0\.1)(?::\d+)?\/\w+_test$/.test(
  testDb,
);
const owner = { id: 71, status: "active", tenantId: "platform", role: "admin", isCron: false };
const base = "/api/auth/owner/google/link",
  origin = "https://hrb.it.com";
const googleCallback = "/api/auth/callback/google";
const email = "synthetic@example.invalid",
  session = "app_session_id=synthetic";
const scopes =
  "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/drive.readonly";
const headers = { "content-type": "application/json", "x-hrb-google": "1", origin, cookie: session };
const liveFetch = globalThis.fetch;
const expectedRefresh = "unit.refresh.0123456789";
const token = {
  access_token: "unit.access.0123456789",
  refresh_token: expectedRefresh,
  token_type: "Bearer",
  scope: scopes,
  expires_in: 3600,
};
let tokenData: any, driveMail: string, gmailAddress: string, deniedRefresh: boolean;
const provider = vi.fn(async (url: string, init: RequestInit) => {
  expect(init.redirect).toBe("error");
  const path = new URL(url);
  if (url === "https://oauth2.googleapis.com/token") {
    expect(init.method).toBe("POST");
    const params = init.body as URLSearchParams;
    if (params.get("grant_type") === "refresh_token") {
      expect(params.get("refresh_token")).toBe(expectedRefresh);
      return deniedRefresh
        ? Response.json({ error: "invalid_grant" }, { status: 400 })
        : Response.json({ ...token, refresh_token: undefined, scope: undefined });
    }
    expect(params.get("redirect_uri")).toBe(origin + googleCallback);
    expect(params.get("code_verifier")).toHaveLength(86);
    return Response.json(tokenData);
  }
  expect(init.method).toBe("GET");
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer " + token.access_token);
  if (path.pathname.endsWith("/profile")) return Response.json({ emailAddress: gmailAddress });
  if (path.pathname.endsWith("/about")) return Response.json({ user: { emailAddress: driveMail } });
  if (path.pathname.endsWith("/files"))
    return Response.json({
      files: [{ id: "file1", name: "demo", webViewLink: "https://untrusted.invalid" }],
    });
  if (path.pathname.endsWith("/messages")) return Response.json({ messages: [{ id: "mail1" }] });
  if (path.pathname.endsWith("/messages/mail1") && path.searchParams.get("format") === "metadata")
    return Response.json({
      id: "mail1",
      payload: { headers: [{ name: "Subject", value: "test" }], body: "private" },
    });
  throw Error("unexpected request");
});
describe.skipIf(!enabled)("Madar paired offline access with disposable PostgreSQL", () => {
  let db: pg.Client;
  let server: ReturnType<express.Express["listen"]>, url: string;
  beforeAll(async () => {
    db = new pg.Client({ connectionString: testDb });
    await db.connect();
    await db.query(
      "SET search_path=pg_temp; CREATE TEMP TABLE users(id integer primary key); INSERT INTO users VALUES (71),(72)",
    );
    const migration = readFileSync(
      new URL("../../drizzle/0075_madar_elias_google.sql", import.meta.url),
      "utf8",
    );
    await db.query(migration);
    await db.query(migration);
    fixture.db.mockResolvedValue(drizzle(db));
    const app = express();
    app.use(express.json({ limit: "4kb" }), cookieParser());
    // Simulate the Cloud Run proxy only in this isolated test server.
    app.use((req, _res, next) => {
      req.headers.host = "hrb.it.com";
      req.headers["x-forwarded-proto"] = "https";
      next();
    });
    registerEliasGoogleLink(app);
    app.get(googleCallback, (_req, res) => {
      res.status(204).end();
    });
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    url = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    server?.close();
    await db?.end();
  });
  beforeEach(async () => {
    await db.query("DELETE FROM pg_temp.madar_owner_google_links");
    vi.stubEnv("HRB_APP_SCOPE", "business");
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "71,72");
    vi.stubEnv("HRB_ELIAS_GOOGLE_CLIENT_SECRET", "synthetic");
    vi.stubEnv("HRB_SECRET_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
    fixture.authenticate.mockResolvedValue(owner);
    fixture.audit.mockClear();
    tokenData = { ...token };
    gmailAddress = driveMail = email;
    deniedRefresh = false;
    provider.mockClear();
    vi.stubGlobal("fetch", provider);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const get = (path = base, cookie = session) =>
    liveFetch(url + path, { headers: { cookie }, redirect: "manual" });
  const post = (path: string, body: object, extra = {}) =>
    liveFetch(url + base + path, {
      method: "POST",
      headers: { ...headers, ...extra },
      body: JSON.stringify(body),
      redirect: "manual",
    });
  async function begin() {
    const r = await post("/start", {});
    expect(r.status).toBe(200);
    const target = new URL((await r.json()).url);
    expect(target.searchParams.get("scope")).toBe(scopes);
    expect(target.searchParams.get("access_type")).toBe("offline");
    expect(target.searchParams.get("include_granted_scopes")).toBe("false");
    const issued = r.headers.get("set-cookie")!;
    expect(issued).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    const cookie = issued.split(";")[0];
    const state = target.searchParams.get("state");
    expect(target.searchParams.get("code_challenge")).toBe(
      createHash("sha256").update(cookie.split("=")[1]).digest("base64url"),
    );
    return { path: googleCallback + "?state=" + state + "&code=unit_code", cookie: session + "; " + cookie };
  }
  async function connect() {
    const { path, cookie } = await begin();
    const r = await get(path, cookie);
    expect(r.headers.get("location")).toBe("/admin/agent-console?connect=google&googleLink=connected");
    const status = await get();
    expect(status.headers.get("cache-control")).toContain("no-store");
    return (await status.json()).version;
  }
  it("restores after a new session, refreshes on demand, lists metadata only and disconnects", async () => {
    const version = await connect();
    expect(provider).toHaveBeenCalledTimes(3);
    const stored = await db.query("SELECT * FROM pg_temp.madar_owner_google_links");
    expect(JSON.stringify(stored.rows)).not.toMatch(/unit\.access|unit\.refresh|synthetic@/);
    expect(await (await get(base, "app_session_id=other-session")).json()).toEqual({
      configured: true,
      connected: true,
      version,
      email,
    });
    expect((await post("/start", {})).status).toBe(409);
    expect(provider).toHaveBeenCalledTimes(3);
    const drive = await post("/list", { service: "drive", version, query: "" });
    expect((await drive.json()).items[0].text).toBe("demo\nhttps://drive.google.com/open?id=file1");
    const gmail = await post("/list", { service: "gmail", version, query: "secretquery" });
    expect(await gmail.json()).toEqual({ items: [{ id: "mail1", title: "test", detail: "", text: "test" }] });
    expect(JSON.stringify(fixture.audit.mock.calls)).not.toMatch(
      /secretquery|unit\.refresh|unit\.access|synthetic@/,
    );
    expect((await post("/disconnect", { version })).status).toBe(200);
    expect((await post("/list", { service: "gmail", version, query: "" })).status).toBe(409);
    expect(await (await get()).json()).toEqual({ configured: true, connected: false });
  });
  it("leaves login alone and rejects invalid state, reused callbacks and switched sessions", async () => {
    expect((await get(googleCallback + "?state=login")).status).toBe(204);
    const { path, cookie } = await begin();
    for (const args of [
      [path, cookie.replace("synthetic", "other")],
      [path + "x&state=eg1.extra", cookie],
      [path, session],
    ]) {
      const response = await get(args[0], args[1]);
      expect(response.headers.get("location")).toMatch(/googleLink=(denied|expired)$/);
    }
    expect(provider).not.toHaveBeenCalled();
    const runs = await Promise.all([get(path, cookie), get(path, cookie)]);
    expect(runs.filter((r) => r.headers.get("location")?.endsWith("=connected"))).toHaveLength(1);
    expect(provider).toHaveBeenCalledTimes(3);
  });
  it("rejects cross-origin calls, out-of-scope users and caller-supplied privileges", async () => {
    expect((await post("/start", {}, { origin: "https://attacker.invalid" })).status).toBe(403);
    expect((await post("/start", { scope: "write" })).status).toBe(400);
    expect((await post("/start", {}, { authorization: "Bearer synthetic" })).status).toBe(403);
    for (const diff of [
      { isCron: true },
      { id: 99 },
      { role: "user" },
      { tenantId: "subscriber" },
      { status: "disabled" },
    ]) {
      fixture.authenticate.mockResolvedValueOnce({ ...owner, ...diff });
      expect((await get()).status).toBe(403);
    }
    vi.stubEnv("HRB_APP_SCOPE", "office");
    expect((await get()).status).toBe(403);
    expect(provider).not.toHaveBeenCalled();
  });
  it.each(["wrong account", "missing scope", "extra scope", "missing refresh", "denied", "expired"])(
    "fails closed for %s",
    async (mode) => {
      const { path, cookie } = await begin();
      if (mode === "wrong account") driveMail = "other@example.invalid";
      if (mode === "missing scope") tokenData.scope = scopes.split(" ")[0];
      if (mode === "extra scope") tokenData.scope += " https://mail.google.com/";
      if (mode === "missing refresh") delete tokenData.refresh_token;
      if (mode === "expired")
        await db.query("UPDATE pg_temp.madar_owner_google_links SET pending_until=now()-interval '1 minute'");
      const result = await get(path + (mode === "denied" ? "&error=access_denied" : ""), cookie);
      expect(result.headers.get("location")).toMatch(/googleLink=(partial|missing|denied|expired)$/);
      expect((await (await get()).json()).connected).toBe(false);
    },
  );
  it("cannot use another owner's link or an old version, and retires revoked access", async () => {
    const version = await connect();
    fixture.authenticate.mockResolvedValueOnce({ ...owner, id: 72 });
    expect((await post("/list", { service: "gmail", query: "", version })).status).toBe(409);
    expect((await post("/list", { service: "send", query: "", version })).status).toBe(400);
    deniedRefresh = true;
    expect((await post("/list", { service: "gmail", query: "", version })).status).toBe(409);
    expect((await (await get()).json()).connected).toBe(false);
  });
  it("rejects OAuth completion under a different owner even with the original browser cookies", async () => {
    const { path, cookie } = await begin();
    fixture.authenticate.mockResolvedValueOnce({ ...owner, id: 72 });
    expect((await get(path, cookie)).headers.get("location")).toMatch(/googleLink=expired$/);
    expect(provider).not.toHaveBeenCalled();
    expect((await (await get()).json()).connected).toBe(false);
  });

  it("erases revoked ciphertext and blocks subsequent reads on both services", async () => {
    const version = await connect();
    deniedRefresh = true;
    for (const service of ["drive", "gmail"]) {
      const response = await post("/list", { version, service, query: "" });
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: "RECONNECT" });
    }
    const stored = await db.query("SELECT version, sealed_grant FROM pg_temp.madar_owner_google_links");
    expect(stored.rows).toEqual([{ version: null, sealed_grant: null }]);
    expect(provider).toHaveBeenCalledTimes(4);
  });

  it("keeps both owners independent across re-login, unlink and re-link", async () => {
    const first = await connect();
    fixture.authenticate.mockResolvedValue({ ...owner, id: 72 });
    expect(await (await get()).json()).toEqual({ configured: true, connected: false });
    gmailAddress = driveMail = "second@example.invalid";
    const second = await connect();
    expect(second).not.toBe(first);
    expect((await post("/disconnect", { version: first })).status).toBe(409);
    expect((await post("/list", { service: "drive", query: "", version: first })).status).toBe(409);
    expect(await (await get(base, "app_session_id=new")).json()).toMatchObject({
      email: driveMail, version: second,
    });
    expect(provider).toHaveBeenCalledTimes(6);
    fixture.authenticate.mockResolvedValue(owner);
    expect(await (await get()).json()).toMatchObject({ email, version: first });
    expect((await post("/disconnect", { version: first })).status).toBe(200);
    gmailAddress = driveMail = email;
    const next = await connect();
    expect((await post("/disconnect", { version: first })).status).toBe(409);
    expect((await (await get()).json()).version).toBe(next);
    fixture.authenticate.mockResolvedValue({ ...owner, id: 72 });
    expect((await (await get()).json()).version).toBe(second);
  });

  it("preserves the grant on a temporary provider outage and retries without consent", async () => {
    const version = await connect();
    const body = { version, service: "drive", query: "" };
    provider.mockResolvedValueOnce(Response.json({ error: "temporarily_unavailable" }, { status: 503 }));
    expect((await post("/list", body)).status).toBe(503);
    expect((await (await get()).json()).version).toBe(version);
    expect((await post("/list", body)).status).toBe(200);
  });

  it.each(["missing", "expanded"])("rejects %s scopes during renewal before listing", async mode => {
    const version = await connect();
    const scope = mode === "missing" ? scopes.split(" ")[0] : scopes + " https://mail.google.com/";
    provider.mockResolvedValueOnce(Response.json({ ...token, scope }));
    expect((await post("/list", { version, service: "drive", query: "" })).status).toBe(409);
    expect((await (await get()).json()).connected).toBe(false);
    expect(provider).toHaveBeenCalledTimes(4);
  });

  function pauseProvider() {
    let release!: (response: Response) => void;
    let entered!: () => void;
    const pending = new Promise<Response>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { entered = resolve; });
    provider.mockImplementationOnce(async () => { entered(); return pending; });
    return { started, release };
  }

  it("discards a late list when another tab disconnects and reconnects", async () => {
    const version = await connect();
    provider.mockResolvedValueOnce(Response.json(token));
    const { started, release } = pauseProvider();
    const list = post("/list", { version, service: "drive", query: "" });
    await started;
    expect((await post("/disconnect", { version })).status).toBe(200);
    const replacement = await connect();
    release(Response.json({ files: [{ id: "old", name: "private" }] }));
    const response = await list;
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "RECONNECT" });
    expect((await (await get()).json()).version).toBe(replacement);
  });

  it.each(["expired", "rotated"])("a late %s refresh cannot remove or overwrite a newer token", async mode => {
    const version = await connect();
    const body = { version, service: "drive", query: "" };
    const { started, release } = pauseProvider();
    const slow = post("/list", body);
    await started;
    const rotated = "unit.refresh.rotated";
    provider.mockResolvedValueOnce(Response.json({ ...token, refresh_token: rotated }));
    expect((await post("/list", body)).status).toBe(200);
    release(mode === "expired"
      ? Response.json({ error: "invalid_grant" }, { status: 400 })
      : Response.json({ ...token, refresh_token: "unit.refresh.stale" }));
    expect((await slow).status).toBe(409);
    expect((await (await get()).json()).version).toBe(version);
    provider.mockImplementationOnce(async (_url, init) => {
      expect((init.body as URLSearchParams).get("refresh_token")).toBe(rotated);
      return Response.json({ ...token, refresh_token: undefined });
    });
    expect((await post("/list", body)).status).toBe(200);
  });

  it("does not turn a configuration gap into a successful connection", async () => {
    vi.stubEnv("HRB_ELIAS_GOOGLE_CLIENT_SECRET", "");
    expect(await (await get()).json()).toEqual({ configured: false, connected: false });
    expect((await post("/start", {})).status).toBe(503);
    expect(provider).not.toHaveBeenCalled();
  });
});
