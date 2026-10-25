import { createHash, randomUUID } from "node:crypto";
import { createServer, type Server as TcpServer } from "node:net";
import type { Server } from "node:http";
import pg from "pg";
import superjson from "superjson";
import { COOKIE_NAME, REFRESH_COOKIE_NAME } from "../../shared/const";
import { ONBOARDING_REFRESH_COOKIE_NAME, ONBOARDING_SESSION_COOKIE_NAME } from "./sessionBoundary";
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
  async function post(
    path: string,
    input: unknown,
    cookie = "",
    userAgent = "hrb-synthetic-browser/1.0",
  ) {
    return fetch(`${origin}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": userAgent,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(input),
    });
  }
  function responseCookies(response: Response): string[] {
    return response.headers.getSetCookie().map(value => value.split(";")[0]);
  }
  function cookieValue(cookies: string[], name: string): string | undefined {
    return cookies.find(value => value.startsWith(`${name}=`))?.slice(name.length + 1);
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
    const cookies = responseCookies(verified);
    const names = cookies.map(value => value.slice(0, value.indexOf("=")));
    expect(names).toContain(ONBOARDING_SESSION_COOKIE_NAME);
    expect(names).toContain(ONBOARDING_REFRESH_COOKIE_NAME);
    expect(names).not.toContain(COOKIE_NAME);
    expect(names).not.toContain(REFRESH_COOKIE_NAME);
    const cookie = cookies.join("; ");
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
  it("isolates OTP login and refresh rotation from platform credential names", async () => {
    const requested = await post("/api/auth/request-otp", { email: a.email });
    expect(requested.status).toBe(202);
    const message = inbox.findLast(item => item.recipient === a.email);
    const loginCode = message?.body.match(/\\b\\d{6}\\b/)?.[0];
    expect(loginCode).toMatch(/^\\d{6}$/);

    const verified = await post("/api/auth/verify-otp", { email: a.email, code: loginCode });
    expect(verified.status).toBe(200);
    const loginCookies = responseCookies(verified);
    const loginNames = loginCookies.map(value => value.slice(0, value.indexOf("=")));
    expect(loginNames).toContain(ONBOARDING_SESSION_COOKIE_NAME);
    expect(loginNames).toContain(ONBOARDING_REFRESH_COOKIE_NAME);
    expect(loginNames).not.toContain(COOKIE_NAME);
    expect(loginNames).not.toContain(REFRESH_COOKIE_NAME);
    const originalRefresh = cookieValue(loginCookies, ONBOARDING_REFRESH_COOKIE_NAME);
    expect(originalRefresh?.length).toBeGreaterThan(40);

    const platformNamedAttempt = await post(
      "/api/auth/refresh",
      {},
      `${REFRESH_COOKIE_NAME}=${originalRefresh}`,
    );
    expect(platformNamedAttempt.status).toBe(401);
    const afterRejectedPlatformCookie = await pool.query(
      "SELECT count(*) FILTER (WHERE NOT s.revoked)::int AS active FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1",
      [a.email],
    );
    expect(afterRejectedPlatformCookie.rows[0].active).toBe(2);

    const refreshed = await post("/api/auth/refresh", {}, loginCookies.join("; "));
    expect(refreshed.status).toBe(200);
    const refreshedCookies = responseCookies(refreshed);
    const refreshedNames = refreshedCookies.map(value => value.slice(0, value.indexOf("=")));
    expect(refreshedNames).toContain(ONBOARDING_SESSION_COOKIE_NAME);
    expect(refreshedNames).toContain(ONBOARDING_REFRESH_COOKIE_NAME);
    expect(refreshedNames).not.toContain(COOKIE_NAME);
    expect(refreshedNames).not.toContain(REFRESH_COOKIE_NAME);
    expect(cookieValue(refreshedCookies, ONBOARDING_REFRESH_COOKIE_NAME)).not.toBe(originalRefresh);
    expect((await journey({ ...a, cookie: refreshedCookies.join("; ") })).identity.tenant_name).toBe(a.businessName);
    const afterRotation = await pool.query(
      "SELECT count(*) FILTER (WHERE NOT s.revoked)::int AS active, count(*) FILTER (WHERE s.revoked)::int AS revoked FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1",
      [a.email],
    );
    expect(afterRotation.rows[0]).toMatchObject({ active: 2, revoked: 1 });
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
  async function requestPrefill(
    account: Account,
    identifierType: "QR" | "BARCODE",
    identifier: string,
    itemDraft = { displayName: `Synthetic item ${identifier.slice(-24)}`, labelColor: "BLUE" as const },
  ) {
    const response = await post(
      "/api/trpc/businessOnboarding.requestBusinessPrefill",
      superjson.serialize({ identifierType, identifier, itemDraft }),
      account.cookie,
    );
    expect(response.status).toBe(200);
    const payload = await response.json();
    return superjson.deserialize(payload.result.data) as {
      requestId: string; status: string; reused: boolean; externalLookupPerformed: boolean;
      serverConfirmed: boolean; itemDraft: { displayName: string; labelColor: "DARK_PINK" | "BLUE" | "YELLOW" } | null;
    };
  }

  it("coalesces six concurrent prefill retries into one tenant record and one audit event", async () => {
    const identifier = `${prefix}-same-qr`;
    const requests = await Promise.all(Array.from({ length: 6 }, () => requestPrefill(a, "QR", identifier)));
    const ids = new Set(requests.map(item => item.requestId));
    expect(ids.size).toBe(1);
    expect(requests.filter(item => !item.reused)).toHaveLength(1);
    expect(requests.every(item => item.status === "PREFILL_PENDING_CONFIRMATION" && item.serverConfirmed && item.itemDraft?.labelColor === "BLUE" && !item.externalLookupPerformed)).toBe(true);
    const requestId = requests[0].requestId;
    const identifierHash = createHash("sha256").update(identifier).digest("hex");
    const records = await pool.query(
      "SELECT request_id::text AS request_id FROM business_prefill_requests WHERE tenant_id=$1 AND identifier_type=$2 AND identifier_hash=$3",
      [a.tenantId, "QR", identifierHash],
    );
    expect(records.rows.map(row => row.request_id)).toEqual([requestId]);
    const audits = await pool.query(
      "SELECT count(*)::int AS total, min(detail #>> '{itemDraft,labelColor}') AS label_color FROM business_onboarding_audit_log WHERE tenant_id=$1 AND action='BUSINESS_PREFILL_REQUESTED' AND subject_ref=$2",
      [a.tenantId, requestId],
    );
    expect(audits.rows[0]).toMatchObject({ total: 1, label_color: "BLUE" });
  });

  it("rejects a changed item definition for the same active identifier instead of creating a second effect", async () => {
    const identifier = `${prefix}-conflicting-item`;
    const first = await requestPrefill(a, "QR", identifier, { displayName: "First item", labelColor: "DARK_PINK" });
    const response = await post(
      "/api/trpc/businessOnboarding.requestBusinessPrefill",
      superjson.serialize({ identifierType: "QR", identifier, itemDraft: { displayName: "Changed item", labelColor: "YELLOW" } }),
      a.cookie,
    );
    expect(response.status).toBe(409);
    const rows = await pool.query(
      "SELECT count(*)::int AS total FROM business_prefill_requests WHERE tenant_id=$1 AND request_id=$2",
      [a.tenantId, first.requestId],
    );
    expect(rows.rows[0].total).toBe(1);
  });

  it("keeps prefill requests isolated by tenant and type, and permits retry after rejection", async () => {
    const identifier = `${prefix}-shared-input`;
    const tenantA = await requestPrefill(a, "QR", identifier);
    const tenantB = await requestPrefill(b, "QR", identifier);
    const barcodeA = await requestPrefill(a, "BARCODE", identifier);
    expect(new Set([tenantA.requestId, tenantB.requestId, barcodeA.requestId]).size).toBe(3);
    const repeat = await requestPrefill(a, "QR", identifier);
    expect(repeat.requestId).toBe(tenantA.requestId);
    expect(repeat.reused).toBe(true);
    await pool.query(
      "UPDATE business_prefill_requests SET status='REJECTED' WHERE request_id=$1 AND tenant_id=$2",
      [tenantA.requestId, a.tenantId],
    );
    const renewed = await requestPrefill(a, "QR", identifier);
    expect(renewed.reused).toBe(false);
    expect(renewed.requestId).not.toBe(tenantA.requestId);
    expect(renewed.requestId).not.toBe(tenantB.requestId);
    expect(renewed.requestId).not.toBe(barcodeA.requestId);
  });
  async function prefillReviewQueue(account: Account) {
    const response = await fetch(`${origin}/api/trpc/businessOnboarding.listPrefillReviewQueue`, {
      headers: { cookie: account.cookie },
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    return superjson.deserialize(payload.result.data) as Array<{
      requestId: string; status: string; identifierType: string;
      itemDraft: { displayName: string; labelColor: string } | null;
    }>;
  }

  async function prefillReceipt(account: Account, requestId: string) {
    const input = encodeURIComponent(JSON.stringify(superjson.serialize({ requestId })));
    const response = await fetch(`${origin}/api/trpc/businessOnboarding.getPrefillReceipt?input=${input}`, {
      headers: { cookie: account.cookie },
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    return superjson.deserialize(payload.result.data) as null | {
      requestId: string; status: string; identifierType: string; resultReference: string | null;
      itemDraft: { displayName: string; labelColor: string };
    };
  }

  async function reviewPrefill(
    account: Account,
    requestId: string,
    decision: "APPROVE" | "REJECT",
    reason?: string,
  ) {
    const response = await post(
      "/api/trpc/businessOnboarding.reviewPrefillItemDraft",
      superjson.serialize({ requestId, decision, ...(reason ? { reason } : {}) }),
      account.cookie,
    );
    const payload = await response.json();
    return { response, data: response.ok ? superjson.deserialize(payload.result.data) as {
      requestId: string; status: string; reused: boolean; inventoryItemCreated: boolean;
    } : null };
  }

  it("keeps owner item-draft review tenant-scoped and records one terminal decision", async () => {
    const request = await requestPrefill(a, "QR", `${prefix}-owner-review`, {
      displayName: "Owner review item", labelColor: "YELLOW",
    });
    const otherTenant = await requestPrefill(b, "QR", `${prefix}-owner-review`, {
      displayName: "Other tenant item", labelColor: "BLUE",
    });
    const queueA = await prefillReviewQueue(a);
    const queueB = await prefillReviewQueue(b);
    expect(queueA.some(item => item.requestId === request.requestId)).toBe(true);
    expect(queueA.some(item => item.requestId === otherTenant.requestId)).toBe(false);
    expect(queueB.some(item => item.requestId === otherTenant.requestId)).toBe(true);
    expect(queueB.some(item => item.requestId === request.requestId)).toBe(false);
    expect(JSON.stringify(queueA)).not.toContain(`${prefix}-owner-review`);

    const exactOwn = await prefillReceipt(a, request.requestId);
    const exactForeign = await prefillReceipt(b, request.requestId);
    expect(exactOwn).toMatchObject({
      requestId: request.requestId,
      status: "PREFILL_PENDING_CONFIRMATION",
      identifierType: "QR",
      resultReference: null,
      itemDraft: { displayName: "Owner review item", labelColor: "YELLOW" },
    });
    expect(exactForeign).toBeNull();
    expect(JSON.stringify(exactOwn)).not.toContain(`${prefix}-owner-review`);

    const foreign = await reviewPrefill(b, request.requestId, "APPROVE");
    expect(foreign.response.status).toBe(404);

    const first = await reviewPrefill(a, request.requestId, "APPROVE");
    const replay = await reviewPrefill(a, request.requestId, "APPROVE");
    expect(first.response.status).toBe(200);
    expect(first.data).toMatchObject({ status: "CONFIRMED", reused: false, inventoryItemCreated: false });
    expect(replay.data).toMatchObject({ status: "CONFIRMED", reused: true, inventoryItemCreated: false });

    const record = await pool.query(
      "SELECT status, confirmed_by IS NOT NULL AS actor_recorded, confirmed_at IS NOT NULL AS reviewed_at_recorded FROM business_prefill_requests WHERE tenant_id=$1 AND request_id=$2",
      [a.tenantId, request.requestId],
    );
    expect(record.rows[0]).toMatchObject({ status: "CONFIRMED", actor_recorded: true, reviewed_at_recorded: true });
    const audits = await pool.query(
      "SELECT count(*)::int AS total FROM business_onboarding_audit_log WHERE tenant_id=$1 AND action='PREFILL_ITEM_DRAFT_APPROVED' AND subject_ref=$2",
      [a.tenantId, request.requestId],
    );
    expect(audits.rows[0].total).toBe(1);
  });

  async function admitInventory(account: Account) {
    await pool.query("UPDATE tenant_registrations SET verification_status='VERIFIED', verified_at=now() WHERE tenant_id=$1", [account.tenantId]);
    await pool.query(`
      UPDATE legal_data_admissions
      SET status='APPROVED', privacy_notice_version='synthetic-v1', dpa_version='synthetic-v1',
          retention_policy_version='synthetic-v1', incident_response_version='synthetic-v1',
          isolation_revision='synthetic-test', data_residency_reviewed=true, approved_at=now()
      WHERE tenant_id=$1
    `, [account.tenantId]);
    await pool.query(`
      INSERT INTO tenant_subscriptions (tenant_id,plan_code,status,activated_at,auto_renew)
      VALUES ($1,'SYNTHETIC_TEST','ACTIVE',now(),false)
      ON CONFLICT (tenant_id) DO UPDATE SET status='ACTIVE', activated_at=now(), updated_at=now()
    `, [account.tenantId]);
  }

  async function createItemFromPrefill(account: Account, requestId: string, sku: string) {
    const response = await post(
      "/api/trpc/inventory.createItemFromApprovedPrefill",
      superjson.serialize({ requestId, sku }),
      account.cookie,
    );
    const payload = await response.json();
    return { response, data: response.ok ? superjson.deserialize(payload.result.data) as {
      requestId: string; itemId: number; sku: string; quantity: string; resultReference: string;
      reused: boolean; stockMovementCreated: boolean; accountingEntryCreated: boolean;
    } : null };
  }

  it("creates one zero-quantity tenant item from one approved draft and reuses its receipt", async () => {
    await admitInventory(a); await admitInventory(b);
    const request = await requestPrefill(a, "QR", `${prefix}-approved-item`, {
      displayName: "Approved inventory item", labelColor: "DARK_PINK",
    });
    expect((await reviewPrefill(a, request.requestId, "APPROVE")).response.status).toBe(200);

    const attempts = await Promise.all(Array.from({ length: 6 }, () =>
      createItemFromPrefill(a, request.requestId, `${prefix}-SKU`),
    ));
    expect(attempts.every(item => item.response.status === 200)).toBe(true);
    expect(attempts.filter(item => !item.data?.reused)).toHaveLength(1);
    expect(new Set(attempts.map(item => item.data?.itemId)).size).toBe(1);
    expect(attempts.every(item => item.data?.quantity === "0.000" &&
      item.data.stockMovementCreated === false && item.data.accountingEntryCreated === false)).toBe(true);

    const itemId = attempts[0].data!.itemId;
    expect(await prefillReceipt(a, request.requestId)).toMatchObject({
      requestId: request.requestId,
      status: "CONFIRMED",
      resultReference: `inventory-item:${itemId}`,
      itemDraft: { displayName: "Approved inventory item", labelColor: "DARK_PINK" },
    });
    expect(await prefillReceipt(b, request.requestId)).toBeNull();
    const item = await pool.query(
      "SELECT id,sku,name,quantity::text AS quantity FROM inventory_items WHERE tenant_id=$1 AND id=$2",
      [a.tenantId, itemId],
    );
    expect(item.rows).toEqual([{
      id: itemId, sku: `${prefix}-SKU`, name: "Approved inventory item", quantity: "0.000",
    }]);
    const movement = await pool.query(
      "SELECT count(*)::int AS total FROM inventory_movements WHERE tenant_id=$1 AND item_id=$2",
      [a.tenantId, itemId],
    );
    expect(movement.rows[0].total).toBe(0);
    const audit = await pool.query(
      "SELECT count(*)::int AS total FROM business_onboarding_audit_log WHERE tenant_id=$1 AND action='PREFILL_INVENTORY_ITEM_CREATED' AND subject_ref=$2",
      [a.tenantId, request.requestId],
    );
    expect(audit.rows[0].total).toBe(1);

    const changedSku = await createItemFromPrefill(a, request.requestId, `${prefix}-CHANGED`);
    expect(changedSku.response.status).toBe(409);
    const foreign = await createItemFromPrefill(b, request.requestId, `${prefix}-SKU`);
    expect(foreign.response.status).toBe(404);
  });


  it("coalesces concurrent refresh retries into one successor session", async () => {
    const requested = await post("/api/auth/request-otp", { email: a.email });
    expect(requested.status).toBe(202);
    const message = inbox.findLast(item => item.recipient === a.email);
    const loginCode = message?.body.match(/\b\d{6}\b/)?.[0];
    expect(loginCode).toMatch(/^\d{6}$/);
    const verified = await post("/api/auth/verify-otp", { email: a.email, code: loginCode });
    expect(verified.status).toBe(200);
    const currentCookies = responseCookies(verified);
    const originalRefresh = cookieValue(currentCookies, ONBOARDING_REFRESH_COOKIE_NAME);
    expect(originalRefresh?.length).toBeGreaterThan(40);

    const before = await pool.query(
      "SELECT count(*) FILTER (WHERE NOT s.revoked)::int AS active, count(*)::int AS total FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1",
      [a.email],
    );
    const attempts = await Promise.all(
      Array.from({ length: 8 }, () => post("/api/auth/refresh", {}, currentCookies.join("; "))),
    );
    expect(attempts.every(response => response.status === 200)).toBe(true);
    const issuedCookies = attempts.map(responseCookies);
    const successorRefreshes = new Set(
      issuedCookies.map(cookies => cookieValue(cookies, ONBOARDING_REFRESH_COOKIE_NAME)),
    );
    expect(successorRefreshes.size).toBe(1);
    const successorRefresh = [...successorRefreshes][0];
    expect(successorRefresh).toBeTruthy();
    expect(successorRefresh).not.toBe(originalRefresh);
    expect(issuedCookies.every(cookies =>
      cookieValue(cookies, ONBOARDING_SESSION_COOKIE_NAME) &&
      cookieValue(cookies, ONBOARDING_REFRESH_COOKIE_NAME) === successorRefresh,
    )).toBe(true);

    expect((await journey({ ...a, cookie: issuedCookies[0].join("; ") })).identity.tenant_name).toBe(a.businessName);
    const successorHash = createHash("sha256").update(successorRefresh!).digest("hex");
    const after = await pool.query(
      "SELECT count(*) FILTER (WHERE NOT s.revoked)::int AS active, count(*)::int AS total, count(*) FILTER (WHERE s.refresh_token_hash=$2 AND NOT s.revoked)::int AS successors FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1",
      [a.email, successorHash],
    );
    expect(after.rows[0]).toMatchObject({
      active: before.rows[0].active,
      total: before.rows[0].total + 1,
      successors: 1,
    });
  });


  it("lists only the signed-in owner's safe device sessions and revokes one exact session", async () => {
    const login = async (account: Account, userAgent: string) => {
      const requested = await post("/api/auth/request-otp", { email: account.email }, "", userAgent);
      expect(requested.status).toBe(202);
      const message = inbox.findLast(item => item.recipient === account.email);
      const code = message?.body.match(/\b\d{6}\b/)?.[0];
      expect(code).toMatch(/^\d{6}$/);
      const verified = await post("/api/auth/verify-otp", { email: account.email, code }, "", userAgent);
      expect(verified.status).toBe(200);
      return responseCookies(verified);
    };
    const foreignCookies = await login(b, "Mozilla/5.0 (Linux; Android 15) Chrome/130.0");
    const firstCookies = await login(a, "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0");
    const currentCookies = await login(a, "Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari/604.1");

    const listed = await fetch(`${origin}/api/auth/sessions`, {
      headers: { cookie: currentCookies.join("; ") },
    });
    expect(listed.status).toBe(200);
    const payload = await listed.json() as { sessions: Array<{
      sessionId: number; current: boolean; device: string; browser: string;
      createdAt: string; expiresAt: string; ipAddress?: string; deviceInfo?: string;
    }> };
    expect(payload.sessions.filter(item => item.current)).toHaveLength(1);
    expect(payload.sessions.some(item => item.device === "IPHONE_IPAD" && item.browser === "SAFARI")).toBe(true);
    expect(payload.sessions.every(item => !("ipAddress" in item) && !("deviceInfo" in item))).toBe(true);

    const foreignRefresh = cookieValue(foreignCookies, ONBOARDING_REFRESH_COOKIE_NAME)!;
    const foreignHash = createHash("sha256").update(foreignRefresh).digest("hex");
    const foreignRow = await pool.query("SELECT id FROM sessions WHERE refresh_token_hash=$1", [foreignHash]);
    const foreignAttempt = await post(
      "/api/auth/sessions/revoke",
      { sessionId: foreignRow.rows[0].id },
      currentCookies.join("; "),
    );
    expect(foreignAttempt.status).toBe(404);
    expect((await post("/api/auth/refresh", {}, foreignCookies.join("; "), "Mozilla/5.0 (Linux; Android 15) Chrome/130.0")).status).toBe(200);

    const firstRefresh = cookieValue(firstCookies, ONBOARDING_REFRESH_COOKIE_NAME)!;
    const firstHash = createHash("sha256").update(firstRefresh).digest("hex");
    const firstRow = await pool.query("SELECT id FROM sessions WHERE refresh_token_hash=$1", [firstHash]);
    const revoked = await post(
      "/api/auth/sessions/revoke",
      { sessionId: firstRow.rows[0].id },
      currentCookies.join("; "),
    );
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toMatchObject({
      success: true, revokedSessionId: firstRow.rows[0].id, currentSessionRevoked: false,
    });

    const listedAgain = await fetch(`${origin}/api/auth/sessions`, {
      headers: { cookie: currentCookies.join("; ") },
    });
    const after = await listedAgain.json() as { sessions: Array<{ sessionId: number; current: boolean }> };
    expect(after.sessions.some(item => item.sessionId === firstRow.rows[0].id)).toBe(false);
    const audits = await pool.query(
      "SELECT count(*)::int AS total FROM audit_trail WHERE tenant_id=$1 AND action='session_revoked_by_owner' AND entity_id=$2",
      [a.tenantId, String(firstRow.rows[0].id)],
    );
    expect(audits.rows[0].total).toBe(1);

    const current = payload.sessions.find(item => item.current)!;
    const revokedCurrent = await post(
      "/api/auth/sessions/revoke",
      { sessionId: current.sessionId },
      currentCookies.join("; "),
    );
    expect(revokedCurrent.status).toBe(200);
    expect(await revokedCurrent.json()).toMatchObject({ currentSessionRevoked: true });
    expect((await fetch(`${origin}/api/auth/sessions`, {
      headers: { cookie: currentCookies.join("; ") },
    })).status).toBe(401);
  });

  it("revokes every session for one tenant owner without affecting the other institution", async () => {
    const requested = await post("/api/auth/request-otp", { email: a.email });
    expect(requested.status).toBe(202);
    const message = inbox.findLast(item => item.recipient === a.email);
    const loginCode = message?.body.match(/\b\d{6}\b/)?.[0];
    expect(loginCode).toMatch(/^\d{6}$/);
    const verified = await post("/api/auth/verify-otp", { email: a.email, code: loginCode });
    expect(verified.status).toBe(200);
    const currentCookies = responseCookies(verified);

    const response = await post("/api/auth/logout-all", {}, currentCookies.join("; "));
    expect(response.status).toBe(200);
    const logoutReceipt = await response.json();
    expect(logoutReceipt).toMatchObject({ success: true });
    expect(logoutReceipt.revokedSessions).toBeGreaterThan(0);
    const cleared = response.headers.getSetCookie();
    expect(cleared.some(value => value.startsWith(`${ONBOARDING_SESSION_COOKIE_NAME}=`))).toBe(true);
    expect(cleared.some(value => value.startsWith(`${ONBOARDING_REFRESH_COOKIE_NAME}=`))).toBe(true);
    expect(cleared.some(value => value.startsWith(`${COOKIE_NAME}=`))).toBe(false);
    expect(cleared.some(value => value.startsWith(`${REFRESH_COOKIE_NAME}=`))).toBe(false);

    const ownDenied = await fetch(`${origin}/api/trpc/businessOnboarding.journey`, { headers: { cookie: a.cookie } });
    expect(ownDenied.status).toBe(401);
    expect((await journey(b)).identity.tenant_name).toBe(b.businessName);
    const sessionsAfter = await pool.query(
      "SELECT count(*) FILTER (WHERE NOT s.revoked)::int AS active, count(*) FILTER (WHERE s.revoked)::int AS revoked FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1",
      [a.email],
    );
    expect(sessionsAfter.rows[0].active).toBe(0);
    expect(sessionsAfter.rows[0].revoked).toBeGreaterThanOrEqual(3);
  });

  it("revokes the refresh chain when a rotated token is replayed from another request context", async () => {
    const requested = await post("/api/auth/request-otp", { email: b.email });
    expect(requested.status).toBe(202);
    const message = inbox.findLast(item => item.recipient === b.email);
    const loginCode = message?.body.match(/\b\d{6}\b/)?.[0];
    expect(loginCode).toMatch(/^\d{6}$/);
    const verified = await post("/api/auth/verify-otp", { email: b.email, code: loginCode });
    expect(verified.status).toBe(200);
    const predecessorCookies = responseCookies(verified);

    const rotated = await post("/api/auth/refresh", {}, predecessorCookies.join("; "));
    expect(rotated.status).toBe(200);
    const successorCookies = responseCookies(rotated);

    const replay = await post(
      "/api/auth/refresh",
      {},
      predecessorCookies.join("; "),
      "hrb-synthetic-stolen-token-client/1.0",
    );
    expect(replay.status).toBe(401);
    expect((await post("/api/auth/refresh", {}, successorCookies.join("; "))).status).toBe(401);

    const sessionsAfter = await pool.query(
      "SELECT count(*) FILTER (WHERE NOT s.revoked)::int AS active FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1",
      [b.email],
    );
    expect(sessionsAfter.rows[0].active).toBe(0);
    const audits = await pool.query(
      "SELECT count(*)::int AS total FROM audit_trail WHERE tenant_id=$1 AND action='refresh_token_context_mismatch'",
      [b.tenantId],
    );
    expect(audits.rows[0].total).toBe(1);
  });

  async function journeyEvents(account: Account) {
    const response = await fetch(`${origin}/api/onboarding/journey-events`, {
      headers: { cookie: account.cookie },
    });
    expect(response.status).toBe(200);
    return response.json() as Promise<{
      visits: Array<{
        visitId: string; state: string; durationMs: number | null;
        blockedDurationMs: number | null;
      }>;
      truncated: boolean; visitLimit: number;
    }>;
  }

  it("denies anonymous telemetry and records replay-safe server-timed owner progress", async () => {
    const visitId = randomUUID();
    const started = { visitId, pageCode: "BUSINESS_IDENTITY", sequence: 1, eventType: "STARTED", reasonCode: null };
    expect((await post("/api/onboarding/journey-events", started)).status).toBe(401);
    expect((await fetch(`${origin}/api/onboarding/journey-events`)).status).toBe(401);

    const first = await post("/api/onboarding/journey-events", started, a.cookie);
    expect(first.status).toBe(201);
    const replay = await post("/api/onboarding/journey-events", started, a.cookie);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ visitId, sequence: 1, reused: true });
    const conflict = await post(
      "/api/onboarding/journey-events",
      { ...started, eventType: "STOPPED", reasonCode: "PAGE_HIDDEN" },
      a.cookie,
    );
    expect(conflict.status).toBe(409);

    expect((await post("/api/onboarding/journey-events", {
      visitId, pageCode: "BUSINESS_IDENTITY", sequence: 2,
      eventType: "BLOCKED", reasonCode: "REQUIRED_INPUT",
    }, a.cookie)).status).toBe(201);
    const open = (await journeyEvents(a)).visits.find(item => item.visitId === visitId)!;
    expect(open.durationMs).toBeNull();
    expect(open.blockedDurationMs).toBeNull();
    expect((await post("/api/onboarding/journey-events", {
      visitId, pageCode: "BUSINESS_IDENTITY", sequence: 3,
      eventType: "RESUMED", reasonCode: null,
    }, a.cookie)).status).toBe(201);
    expect((await post("/api/onboarding/journey-events", {
      visitId, pageCode: "BUSINESS_IDENTITY", sequence: 4,
      eventType: "COMPLETED", reasonCode: null,
    }, a.cookie)).status).toBe(201);
    const completed = (await journeyEvents(a)).visits.find(item => item.visitId === visitId)!;
    expect(completed.state).toBe("COMPLETED");
    expect(completed.durationMs).not.toBeNull();
    expect(completed.blockedDurationMs).not.toBeNull();
  });

  it("isolates telemetry readback by tenant and actor", async () => {
    const aVisits = await journeyEvents(a);
    const bVisits = await journeyEvents(b);
    expect(aVisits.visits.length).toBeGreaterThan(0);
    const aIds = new Set(aVisits.visits.map(item => item.visitId));
    expect(bVisits.visits.every(item => !aIds.has(item.visitId))).toBe(true);
  });

  it("converges concurrent same-sequence retries on one stored event", async () => {
    const visitId = randomUUID();
    expect((await post("/api/onboarding/journey-events", {
      visitId, pageCode: "OWNER_REVIEW", sequence: 1,
      eventType: "STARTED", reasonCode: null,
    }, a.cookie)).status).toBe(201);
    const stopped = {
      visitId, pageCode: "OWNER_REVIEW", sequence: 2,
      eventType: "STOPPED", reasonCode: "PAGE_HIDDEN",
    };
    const responses = await Promise.all(Array.from({ length: 8 }, () =>
      post("/api/onboarding/journey-events", stopped, a.cookie),
    ));
    expect(responses.every(response => response.status === 200 || response.status === 201)).toBe(true);
    const rows = await pool.query(
      "SELECT count(*)::int AS total FROM business_onboarding_audit_log WHERE tenant_id=$1 AND actor_id=(SELECT id FROM users WHERE email=$2) AND action='ONBOARDING_PAGE_EVENT' AND subject_ref=$3",
      [a.tenantId, a.email, visitId],
    );
    expect(rows.rows[0].total).toBe(2);
  });

  it("returns complete recent visits and reports the bounded readback window", async () => {
    for (let index = 0; index < 21; index += 1) {
      const visitId = randomUUID();
      expect((await post("/api/onboarding/journey-events", {
        visitId, pageCode: "STATUS_REVIEW", sequence: 1,
        eventType: "STARTED", reasonCode: null,
      }, a.cookie)).status).toBe(201);
      expect((await post("/api/onboarding/journey-events", {
        visitId, pageCode: "STATUS_REVIEW", sequence: 2,
        eventType: "COMPLETED", reasonCode: null,
      }, a.cookie)).status).toBe(201);
    }
    const readback = await journeyEvents(a);
    expect(readback.visitLimit).toBe(20);
    expect(readback.truncated).toBe(true);
    expect(readback.visits).toHaveLength(20);
    expect(readback.visits.every(item => item.state === "COMPLETED")).toBe(true);
  });


});

