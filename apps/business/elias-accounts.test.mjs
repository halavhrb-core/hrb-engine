import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  accountCall,
  consentPage,
  readAccount,
  sameConsent,
  hasDedicatedCard,
  previewRows,
  RequestFailure,
} from "../../client/src/components/eliasAccountsApi.ts";

const version = "485b086d-4c86-4261-afb0-69c13e67cc29";

test("returning to Elias requests owner-scoped status without a new consent prompt", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return Response.json({
      state: "connected",
      email: "owner@example.invalid",
      version,
      services: ["mail", "files"],
      privateField: "ignore",
    });
  };
  for (const id of ["google", "microsoft"]) {
    const data = await accountCall(id, { action: "status" }, new AbortController().signal);
    assert.deepEqual(readAccount(data), {
      state: "connected",
      email: "owner@example.invalid",
      version,
      services: ["mail", "files"],
    });
    const { url, options } = requests.at(-1);
    assert.equal(url, "/api/auth/owner/connections/" + id);
    assert.equal(options.headers["x-hrb-owner"], "1");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.mode, "same-origin");
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    assert.deepEqual(JSON.parse(options.body), { action: "status" });
  }
  assert.equal(requests.length, 2);
  globalThis.fetch = async () => Response.json({ error: "owner" }, { status: 403 });
  await assert.rejects(accountCall("google", { action: "status" }, new AbortController().signal), {
    message: "owner",
  });
});

test("saved connection status cannot be synthesized from a redirect or incomplete provider data", () => {
  for (const invalid of [
    { state: "linked" },
    { state: "connected", services: ["mail"] },
    { state: "connected", email: "a@b", services: [] },
    { state: "connected", email: "a@b", services: ["write"] },
  ])
    assert.throws(() => readAccount(invalid), RequestFailure);
  for (const state of ["expired", "blocked", "temporary"])
    assert.equal(readAccount({ state, email: "a@b.invalid", version, services: ["mail"] }).state, state);
  assert.throws(() => previewRows([{ title: "unverified" }]), RequestFailure);
});

test("redirects stay on the selected provider and require a PKCE code flow", () => {
  const address = (google) =>
    (google
      ? "https://accounts.google.com/o/oauth2/v2/auth"
      : "https://login.microsoftonline.com/common/oauth2/v2.0/authorize") +
    "?" +
    new URLSearchParams({
      response_type: "code",
      state: "elias1_" + "a".repeat(43),
      code_challenge_method: "S256",
      code_challenge: "a".repeat(43),
      prompt: "consent",
      client_id: google ? "123-test.apps.googleusercontent.com" : version,
      redirect_uri: "https://hrb.it.com/api/auth/" + (google ? "callback/google" : "microsoft/callback"),
      ...(google
        ? {
            scope:
              "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/drive.readonly",
            access_type: "offline",
            include_granted_scopes: "false",
          }
        : { scope: "Mail.ReadBasic Files.Read User.Read offline_access", response_mode: "query" }),
    });
  const google = address(true),
    ms = address(false);
  const both = ["mail", "files"];
  assert.equal(consentPage("google", google, both), google);
  assert.equal(consentPage("microsoft", ms, both), ms);
  for (const [provider, address] of [["google", google], ["microsoft", ms]]) {
    for (const [index, service] of both.entries()) {
      const single = new URL(address);
      const [mail, files, ...base] = single.searchParams.get("scope").split(" ");
      single.searchParams.set("scope", [[mail, files][index], ...base].join(" "));
      assert.equal(consentPage(provider, single.href, [service]), single.href);
      assert.throws(() => consentPage(provider, single.href, both), RequestFailure);
      assert.throws(() => consentPage(provider, single.href, [both[1 - index]]), RequestFailure);
      assert.throws(() => consentPage(provider, address, [service]), RequestFailure);
    }
  }
  for (const url of [
    ms,
    google.replace("com/", "com.example.invalid/"),
    google.replace("S256", "plain"),
    google.replace("drive.readonly", "drive"),
    google.replace("https:", "http:"),
    google + "#untrusted",
    google.replace("code&", "token&"),
    google.replace("offline", "online"),
    google.replace("hrb.it.com", "example.invalid"),
    google.replace("scopes=false", "scopes=true"),
    google + "&scope=write",
    "invalid",
  ])
    assert.throws(() => consentPage("google", url, both), RequestFailure);
  assert.throws(() => consentPage("google", google, ["mail"]), RequestFailure);
  assert.throws(
    () => consentPage("microsoft", ms.replace("Mail.ReadBasic", "Mail.ReadWrite"), both),
    RequestFailure,
  );
});

test("one explicit tap chooses paired or individual read access, and renewal does not widen access", () => {
  const ui = readFileSync(new URL("../../client/src/components/EliasAccounts.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(ui, /type="checkbox"|!selected\.length|run\("connect"\)/);
  assert.match(ui, /run\("connect", services\)[\s\S]*ربط البريد والملفات معًا/);
  assert.match(ui, /!granted\.length &&[\s\S]*run\("connect", \[service\]\)[\s\S]*brand\[service\][\s\S]*فقط/);
  assert.match(ui, /reconnect \? \([\s\S]*run\("connect", granted\)/);
  const renew = ui.slice(ui.indexOf("{reconnect ? ("), ui.indexOf(") : connected ? ("));
  assert.match(renew, /run\("connect", granted\)/);
  assert.doesNotMatch(renew, /run\("connect", services\)/);
  assert.match(ui, /connected \? \([\s\S]*?run\("connect", services\)[\s\S]*?إضافة \{otherService\}/);
  assert.match(ui, /hasDraft &&\s*!window\.confirm/);
  assert.match(ui, /action, services: selection/);
  assert.match(ui, /consentPage\(id, response\.url, selection\)/);
  const unavailable = ui.slice(ui.indexOf("if (unavailable)"), ui.indexOf("const allowLink"));
  assert.match(unavailable, /الربط غير متاح/);
  assert.doesNotMatch(unavailable, /<button|href=|EliasGoogleSetup/);
  assert.doesNotMatch(ui, /fallbackOpen|TemporaryGoogle|استخدام مؤقت/);
});

test("old pages and malformed status cannot reintroduce a saved account", async (t) => {
  const abort = new AbortController();
  const valid = { state: "connected", email: "owner@example.invalid", version, services: ["mail"] };
  t.mock.method(globalThis, "fetch", async () => {
    abort.abort();
    return Response.json(valid);
  });
  await assert.rejects(accountCall("google", { action: "status" }, abort.signal), { name: "AbortError" });
  for (const patch of [
    { version: undefined },
    { version: "a" },
    { email: "a@b.\u202einvalid" },
    { services: ["mail", "mail"] },
  ])
    assert.throws(() => readAccount({ ...valid, ...patch }), RequestFailure);
});

test("durable accounts respect manual reading, confirmation and signed-in page boundaries", () => {
  const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");
  const ui = read("client/src/components/EliasAccounts.tsx");
  const api = read("client/src/components/eliasAccountsApi.ts");
  assert.doesNotMatch(
    ui + api,
    /localStorage|sessionStorage|access_token|refresh_token|client_secret|sendBeacon|postMessage\(|dangerouslySetInnerHTML/,
  );
  assert.match(ui, /addEventListener\("pageshow"/);
  assert.match(ui, /addEventListener\("visibilitychange"/);
  assert.match(ui, /تأكيد الفصل/);
  assert.match(ui, /onInsert\(draft.trim\(\)\)/);
  assert.match(ui, /readAccount\(response\)/);
  const routes = read("server/_core/index.ts");
  assert.match(
    routes,
    /app.use\(cookieParser\(\)\)[\s\S]*registerOwnerConnections\(app\)[\s\S]*registerGoogleSignupRoutes\(app\)[\s\S]*registerMicrosoftOAuthRoutes\(app\)/,
  );
});

test("the optional server secret is pinned on the no-traffic revision only", async () => {
  const { ownerSecretBinding } = await import("./release-doha.mjs");
  assert.deepEqual(ownerSecretBinding(undefined), []);
  assert.deepEqual(ownerSecretBinding("12"), [
    "--update-secrets=HRB_OWNER_GOOGLE_CLIENT_SECRET=GOOGLE_CLIENT_SECRET:12",
  ]);
  for (const bad of ["", "latest", "0", "2,OTHER=X:1", "-1", "1 "])
    assert.throws(() => ownerSecretBinding(bad));
  const script = readFileSync(new URL("./release-doha.mjs", import.meta.url), "utf8");
  assert.match(script, /--no-traffic[\s\S]*?\.\.\.ownerSecrets/);
  assert.doesNotMatch(script, /secrets['"],['"]versions['"],['"]access|VITE_\w*CLIENT_SECRET/);
});

test("the service directory excludes existing cards including Maps and Snapchat, but keeps other enterprise services", () => {
  for (const name of ["Google Maps", "google_maps", "Snapchat", "Gmail", "google_drive", "Google Drive", "Drive", "Gemini/Google", "EliasOps"])
    assert.equal(hasDedicatedCard(name), true);
  for (const name of ["youtube", "Microsoft", "OpenAI"])
    assert.equal(hasDedicatedCard(name), false);
});

test("a reviewed draft must still belong to the same active grant and service", () => {
  const account = { state: "connected", version, email: "owner@example.invalid", services: ["mail", "files"] };
  assert.equal(sameConsent(account, { ...account }, "mail"), true);
  for (const patch of [
    { state: "disconnected" }, { state: "expired" }, { state: "blocked" }, { state: "temporary" },
    { version: "1535a60b-8c97-421e-82c2-df0ea535c029" }, { email: "other@example.invalid" },
    { services: ["files"] },
  ]) assert.equal(sameConsent(account, { ...account, ...patch }, "mail"), false);
});

test("the connectors shortcut and the attachment menu use the same account sheet", () => {
  const ui = (name) => readFileSync(new URL("../../client/src/components/" + name + ".tsx", import.meta.url), "utf8");
  assert.match(ui("OwnerN8nChat"), /aria-label="المكوّنات والربط"/);
  assert.match(ui("EliasActions"), /plugins: "المكوّنات والربط"/);
  assert.match(ui("EliasActions"), /return id === "plugins" \? "permissions" : id/);
  const setup = ui("EliasGoogleSetup");
  assert.match(setup, /ما المطلوب؟/);
  assert.match(setup, /\/api\/auth\/owner\/google\/setup/);
  assert.doesNotMatch(setup, /<input|<textarea|method: "POST"|localStorage|sessionStorage|clipboard|sendBeacon/);
});
