import { before, beforeEach, afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Only the database/ENV and HTTP are synthetic. Exercise the actual policy,
// Graph request builder, same-host transport and permission normalization.
const tenantId = "951b7535-4154-40d8-a8bc-3dd5e2938e1c";
const callback = "https://hrb.it.com/api/auth/microsoft/callback";
const graphId = "reader@example.invalid";
const token = "synthetic-only-token";
const originalFetch = globalThis.fetch;
const scope = process.env.HRB_APP_SCOPE;
export const ENV = {};
let row, ownerMicrosoft, respond, requests;
export function sql(parts, ...args) {
  assert.match(parts.join("?"), /WHERE tenant_id = \? AND provider = 'microsoft'/);
  assert.deepEqual(args, [ENV.defaultTenantId]);
}
export async function getDb() {
  return { execute: async () => ({ rows: row ? [row] : [] }) };
}
before(async () => {
  const source = new URL("../../server/auth/ownerMicrosoft.ts", import.meta.url).href;
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === source) {
        if (["drizzle-orm", "../db", "../_core/env"].includes(specifier))
          return { shortCircuit: true, url: import.meta.url };
        if (["./ownerProvider", "../_core/microsoftOAuthPolicy"].includes(specifier))
          return next(specifier + ".ts", context);
      }
      return next(specifier, context);
    },
  });
  try { ({ ownerMicrosoft } = await import(source)); } finally { hook.deregister(); }
});
beforeEach(() => {
  process.env.HRB_APP_SCOPE = "business";
  Object.assign(ENV, {
    defaultTenantId: "default", microsoftClientSecret: "fake-secret", publicAppUrl: "https://hrb.it.com",
    microsoftClientId: "",
  });
  row = {
    is_enabled: true, client_id: "b23b72ee-8b14-429b-a9b2-50a6d00c2be3",
    tenant_azure_id: tenantId, redirect_uri: callback, scopes: "openid profile email User.Read",
    allow_personal_accounts: true, allow_org_accounts: true,
  };
  requests = [];
  respond = () => Response.json({ value: [] });
  globalThis.fetch = async (url, opts) => {
    requests.push({url, opts});
    return respond(url);
  };
});
afterEach(() => {
  if (scope === undefined) delete process.env.HRB_APP_SCOPE;
  else process.env.HRB_APP_SCOPE = scope;
  globalThis.fetch = originalFetch;
});

test("Microsoft uses the effective HRB registration, delegated read scopes and allowed accounts", async () => {
  const result = await ownerMicrosoft();
  assert.equal(result.redirectUri, callback);
  assert.equal(result.clientId, row.client_id);
  assert.equal(result.authorizationEndpoint, "https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
  assert.deepEqual(result.scopes, ["Mail.ReadBasic", "Files.Read"]);
  assert.deepEqual(result.extraScopes, ["User.Read", "offline_access"]);
  row.allow_personal_accounts = false;
  ENV.microsoftClientId = "27e9b023-5034-451d-82e2-fc34430977fe";
  assert.equal((await ownerMicrosoft()).clientId, ENV.microsoftClientId);
  assert.equal((await ownerMicrosoft()).tokenEndpoint, "https://login.microsoftonline.com/" + tenantId + "/oauth2/v2.0/token");
  row.allow_org_accounts = false;
  row.allow_personal_accounts = true;
  assert.equal((await ownerMicrosoft()).tokenEndpoint, "https://login.microsoftonline.com/consumers/oauth2/v2.0/token");
  assert.equal(requests.length, 0);
});

test("unconfigured registration, another product or a noncanonical callback cannot authorize Graph", async () => {
  const valid = { ...row };
  for (const change of [{ is_enabled: false }, { tenant_azure_id: "common" }, { redirect_uri: callback + "?x=y" },
    { allow_personal_accounts: false, allow_org_accounts: false }, { client_id: "" }, { scopes: "User.Read" }]) {
    row = { ...valid, ...change };
    assert.equal(await ownerMicrosoft(), null);
  }
  row = null;
  assert.equal(await ownerMicrosoft(), null);
  row = valid;
  process.env.HRB_APP_SCOPE = "office";
  assert.equal(await ownerMicrosoft(), null);
  process.env.HRB_APP_SCOPE = "business";
  ENV.microsoftClientSecret = "";
  assert.equal(await ownerMicrosoft(), null);
  assert.equal(requests.length, 0);
});

test("Graph prefixes and sign-in claims normalize, broader grants always fail closed", async () => {
  const { normalizeScopes, profile, list } = await ownerMicrosoft();
  assert.deepEqual(normalizeScopes("openid User.Read offline_access profile email https://graph.microsoft.com/mail.readbasic MAIL.READBASIC Files.Read"),
    ["Mail.ReadBasic", "Files.Read"]);
  for (const extra of ["Mail.Read", "Mail.Send", "Mail.ReadBasic.All", "Files.Read.All", "Files.ReadWrite",
    "https://foreign.invalid/Files.Read", "User.Read.All", "Directory.ReadWrite.All"]) {
    assert.throws(() => normalizeScopes("Mail.ReadBasic " + extra), { code: "blocked" });
    await assert.rejects(profile(token, extra), { code: "blocked" });
    await assert.rejects(list(token, extra, ""), { code: "blocked" });
  }
  assert.equal(requests.length, 0);
});

test("connection checks validate the account and each service independently with only one ID", async () => {
  const provider = await ownerMicrosoft();
  respond = url => url.pathname === "/v1.0/me"
    ? Response.json({id: "reader", mail: null, userPrincipalName: graphId.toUpperCase()})
    : Response.json({value: []});
  for (const permission of provider.scopes) assert.equal(await provider.profile(token, permission), graphId);
  assert.deepEqual(requests.map(r => r.url.pathname), ["/v1.0/me", "/v1.0/me/messages", "/v1.0/me", "/v1.0/me/drive/root/children"]);
  for (const {url, opts} of requests) {
    assert.equal(url.origin, "https://graph.microsoft.com");
    assert.equal(url.href.includes(token), false);
    assert.equal(opts.headers.Authorization, "Bearer " + token);
    assert.equal(opts.method, "GET");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.cache, "no-store");
    if (url.pathname !== "/v1.0/me") {
      assert.equal(url.searchParams.get("$select"), "id");
      assert.equal(url.searchParams.get("$top"), "1");
    }
  }
  for (const [status, code] of [[401, "expired"], [403, "blocked"], [429, "temporary"]]) {
    respond = url => url.pathname === "/v1.0/me"
      ? Response.json({ id: "reader", mail: graphId }) : new Response(token, {status});
    await assert.rejects(provider.profile(token, "Files.Read"), e => e.code === code && !e.message.includes(token));
  }
  respond = () => Response.json({ id: "reader", mail: "bad\n" + graphId });
  await assert.rejects(provider.profile(token, "Mail.ReadBasic"), { code: "invalid" });
});

test("Outlook search returns at most five message headers without bodies or attachments", async () => {
  respond = () => Response.json({value: Array.from({length: 7}, (_, i) => ({
    id: "mail+/=" + i, subject: "عرض\u202e\n سعر", from: {emailAddress: {address: graphId}},
    body: "private", attachments: ["private"], receivedDateTime: "2026-01-03T00:00:00Z",
  }))});
  const result = await (await ownerMicrosoft()).list(token, "Mail.ReadBasic", 'عرض&$expand="attachments"');
  assert.equal(result.length, 5);
  assert.equal(result[0].text, "عرض سعر\nالمرسل " + graphId);
  assert.doesNotMatch(JSON.stringify(result), /private/);
  assert.equal(requests[0].url.searchParams.get("$top"), "5");
  assert.equal(requests[0].url.searchParams.get("$select"), "id,subject,from,receivedDateTime");
  assert.equal(requests[0].url.searchParams.has("$expand"), false);
  assert.equal(requests[0].url.searchParams.has("$search"), true);
});

test("OneDrive file lookup is bounded and ignores sharing secrets and off-site links", async () => {
  const links = ["https://onedrive.live.com/?id=aa!bb&authkey=private", "https://foreign.invalid/private",
    "https://tenant-my.sharepoint.com/personal/user/file.pdf?secret=private"];
  respond = () => Response.json({value: Array.from({length: 12}, (_, i) => ({
    id: "aa!" + i, name: "طلب", webUrl: links[i], "@microsoft.graph.downloadUrl": "private",
  }))});
  const provider = await ownerMicrosoft();
  const items = await provider.list(token, "Files.Read", "O'Neil/سعر?)&$expand=1");
  assert.equal(items.length, 8);
  assert.match(items[0].text, /onedrive\.live\.com/);
  assert.equal(items[1].text, "طلب");
  assert.equal(items[2].text, "طلب\nhttps://tenant-my.sharepoint.com/personal/user/file.pdf");
  assert.doesNotMatch(JSON.stringify(items), /private|foreign/);
  const url = requests[0].url;
  assert.equal(url.origin, "https://graph.microsoft.com");
  assert.equal(url.searchParams.get("$top"), "8");
  assert.equal(url.searchParams.has("$expand"), false);
  assert.equal(decodeURIComponent(url.pathname), "/v1.0/me/drive/root/search(q='O''Neil/سعر?)&$expand=1')");
  respond = () => Response.json({ value: [{ id: "../unsafe" }] });
  await assert.rejects(provider.list(token, "Files.Read", ""), { code: "invalid" });
});
