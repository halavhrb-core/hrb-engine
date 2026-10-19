import { randomUUID } from "node:crypto";
import { createServer, type Server as TcpServer } from "node:net";
import type { Server } from "node:http";
import pg from "pg";
import superjson from "superjson";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// An actual loopback SMTP server. No external mailbox, identity provider, OTP
// verifier, session middleware, API resolver or database is mocked.
function syntheticMailbox() {
  const messages: Array<{ recipient: string; body: string }> = [];
  const server = createServer(socket => {
    let buffer = "", recipient = "", data = false;
    socket.setEncoding("utf8");
    socket.write("220 localhost synthetic SMTP\r\n");
    socket.on("data", chunk => {
      buffer += chunk;
      while (buffer.includes("\r\n")) {
        if (data) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end < 0) return;
          messages.push({ recipient, body: buffer.slice(0, end) });
          buffer = buffer.slice(end + 5); data = false;
          socket.write("250 2.0.0 synthetic message accepted\r\n");
          continue;
        }
        const end = buffer.indexOf("\r\n");
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
        if (/^EHLO|^HELO/i.test(line)) socket.write("250-localhost\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH PLAIN/i.test(line)) socket.write("235 2.7.0 synthetic credentials accepted\r\n");
        else if (/^RCPT TO:/i.test(line)) { recipient = line.replace(/^RCPT TO:\s*<?/i, "").replace(/>.*$/, "").trim().toLowerCase(); socket.write("250 OK\r\n"); }
        else if (/^DATA$/i.test(line)) { data = true; socket.write("354 End with a dot\r\n"); }
        else if (/^QUIT$/i.test(line)) { socket.end("221 Bye\r\n"); return; }
        else socket.write("250 OK\r\n");
      }
    });
    socket.on("error", () => undefined);
  });
  return { server, messages };
}

const suite = process.env.DATABASE_URL ? describe : describe.skip;
suite("phase-one verified HTTP enrollment and two-session tenant isolation", () => {
  let smtp: TcpServer, http: Server, origin: string, pool: pg.Pool;
  let inbox: ReturnType<typeof syntheticMailbox>["messages"];
  const prefix = `phase1-${randomUUID()}`;
  type Account = { email: string; code: string; cookie: string; tenantId: string; businessName: string };
  let a: Account, b: Account;
  beforeAll(async () => {
    const target = new URL(process.env.DATABASE_URL!);
    if (!/test|verify|acceptance|e2e/.test(target.pathname) || !["127.0.0.1", "localhost"].includes(target.hostname)) throw new Error("LOOPBACK_DISPOSABLE_DATABASE_REQUIRED");
    vi.stubEnv("JWT_SECRET", "synthetic-phase1-http-secret-at-least-32-characters");
    const mailbox = syntheticMailbox(); smtp = mailbox.server; inbox = mailbox.messages;
    smtp.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => smtp.once("listening", resolve));
    const smtpAddress = smtp.address();
    if (!smtpAddress || typeof smtpAddress === "string") throw new Error("SMTP_ADDRESS_REQUIRED");
    vi.stubEnv("SMTP_HOST", "127.0.0.1"); vi.stubEnv("SMTP_PORT", String(smtpAddress.port));
    vi.stubEnv("SMTP_USER", "synthetic"); vi.stubEnv("SMTP_PASS", "synthetic"); vi.stubEnv("SMTP_FROM", "synthetic@example.invalid");
    const { createOnboardingApp } = await import("./app");
    http = createOnboardingApp("synthetic-db-test-source").listen(0, "127.0.0.1");
    await new Promise<void>(resolve => http.once("listening", resolve));
    const address = http.address();
    if (!address || typeof address === "string") throw new Error("HTTP_ADDRESS_REQUIRED");
    origin = `http://127.0.0.1:${address.port}`;
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  });
  afterAll(async () => {
    if (http) await new Promise<void>(resolve => http.close(() => resolve()));
    if (smtp) await new Promise<void>(resolve => smtp.close(() => resolve()));
    if (pool) await pool.end();
    vi.unstubAllEnvs();
  });
  async function post(path: string, input: unknown, cookie = "") {
    return fetch(`${origin}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(input) });
  }
  async function enroll(label: string): Promise<Account> {
    const email = `${prefix}-${label}@example.invalid`, businessName = `${prefix}-${label}`;
    const start = await post("/api/auth/subscription/start", { email });
    expect(start.status).toBe(202);
    const message = inbox.findLast(item => item.recipient === email);
    expect(message).toBeDefined();
    const code = message!.body.match(/\b\d{6}\b/)?.[0];
    expect(code).toMatch(/^\d{6}$/);
    const verified = await post("/api/auth/subscription/verify", { email, code, ownerName: "Synthetic Owner", businessName });
    expect(verified.status).toBe(201);
    const result = await verified.json();
    const cookie = verified.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
    expect(cookie.length).toBeGreaterThan(20);
    return { email, code: code!, cookie, tenantId: result.tenantId, businessName };
  }
  async function journey(account: Account) {
    const response = await fetch(`${origin}/api/trpc/businessOnboarding.journey`, { headers: { cookie: account.cookie } });
    expect(response.status).toBe(200);
    const body = await response.json();
    return superjson.deserialize(body.result.data) as { identity: { tenant_name: string; legal_name: string | null }; realDataAllowed: boolean };
  }
  it("delivers SMTP OTPs and creates two distinct institutions through real HTTP", async () => {
    a = await enroll("a"); b = await enroll("b");
    expect(a.tenantId).not.toBe(b.tenantId);
    const rows = await pool.query("SELECT tenant_id FROM users WHERE email = ANY($1::text[])", [[a.email, b.email]]);
    expect(new Set(rows.rows.map(row => row.tenant_id))).toEqual(new Set([a.tenantId, b.tenantId]));
  });
  it("reads back each institution through its own signed browser session", async () => {
    expect((await journey(a)).identity.tenant_name).toBe(a.businessName);
    expect((await journey(b)).identity.tenant_name).toBe(b.businessName);
  });
  it("ignores a foreign tenant field and preserves the other institution", async () => {
    const legalName = `${prefix}-updated-a`;
    const response = await post("/api/trpc/businessOnboarding.submitBusinessIdentity", superjson.serialize({ legalName, tenantId: b.tenantId }), a.cookie);
    expect(response.status).toBe(200);
    const own = await journey(a), other = await journey(b);
    expect(own.identity.legal_name).toBe(legalName);
    expect(other.identity.tenant_name).toBe(b.businessName);
    expect(other.identity.legal_name).not.toBe(legalName);
    expect(own.realDataAllowed).toBe(false); expect(other.realDataAllowed).toBe(false);
  });
  it("rejects reused enrollment OTP without creating another institution", async () => {
    const response = await post("/api/auth/subscription/verify", { email: a.email, code: a.code, ownerName: "Synthetic Owner", businessName: "MUST_NOT_EXIST" });
    expect(response.status).toBe(401);
    const rows = await pool.query("SELECT count(*)::int AS count FROM users WHERE email=$1", [a.email]);
    expect(rows.rows[0].count).toBe(1);
  });
});
