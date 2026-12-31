import { readFileSync } from 'node:fs';
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  connectGoogle, GoogleAccessError, loadGoogleIdentity,
} from "../../client/src/components/eliasGoogleAccess.ts";

const id = "1234-test.apps.googleusercontent.com";
const email = "demo@example.invalid";
const bearer = "synthetic-test-only";
const signal = () => new AbortController().signal;
const scope = service => "https://www.googleapis.com/auth/" + service + ".readonly";
function fixture(t, response, authorize) {
  const calls = [], requests = [];
  const api = {
    initTokenClient(options) {
      return { requestAccessToken() {
        calls.push(options);
        const reply = { access_token: bearer, scope: options.scope, token_type: "Bearer", expires_in: "3550" };
        if (authorize) authorize(options, reply);
        else options.callback(reply);
      } };
    },
    hasGrantedAllScopes(reply, required) { return reply.scope === required; },
  };
  const previousFetch = globalThis.fetch;
  globalThis.window = { google: { accounts: { oauth2: api } } };
  globalThis.fetch = async (url, options) => {
    requests.push({ url: new URL(url), options });
    if (!response) throw new Error("unexpected fetch");
    return response(new URL(url), options);
  };
  t.after(() => { globalThis.fetch = previousFetch; delete globalThis.window; delete globalThis.document; });
  return { requests, calls, api };
}

test("SSR is inert and preloading reuses an existing GIS script without authorization", async t => {
  await assert.rejects(loadGoogleIdentity(), GoogleAccessError);
  const { calls, requests, api } = fixture(t);
  delete window.google;
  const tag = new EventTarget();
  globalThis.document = {
    querySelector(selector) {
      assert.equal(selector, 'script[src="https://accounts.google.com/gsi/client"]');
      return tag;
    },
  };
  const first = loadGoogleIdentity();
  assert.equal(first, loadGoogleIdentity());
  window.google = { accounts: { oauth2: api } };
  tag.dispatchEvent(new Event("load"));
  await first;
  assert.equal(calls.length + requests.length, 0);
});

test("Gmail validates the signed-in profile first and lists at most five headers on demand", async t => {
  const { requests, calls } = fixture(t, url => {
    if (url.pathname.endsWith("/profile")) return Response.json({ emailAddress: email });
    if (url.pathname.endsWith("/messages")) {
      return Response.json({ messages: Array.from({length:8}, (_, i) => ({id:"aa"+i})) });
    }
    return Response.json({
      id:url.pathname.split("/").at(-1), snippet:"PRIVATE", payload:{
        headers:[
          {name:"Subject",value:"اسم\u202e\n الطلب"},
          {name:"FROM",value:"المرسل"},
          {name:"Date",value:"اليوم"},
          {name:"CC",value:"PRIVATE"},
        ],body:{data:"PRIVATE"},
      },
    });
  });
  const pending = connectGoogle("gmail", id, signal());
  assert.equal(calls.length,1, "popup must start inside click");
  const grant = await pending;
  t.after(grant.close);
  assert.equal(calls[0].client_id,id);
  assert.equal(calls[0].scope,scope("gmail"));
  assert.equal(calls[0].include_granted_scopes,false);
  assert.equal(calls[0].prompt,"select_account");
  assert.equal(requests.length,1);
  assert.equal(requests[0].url.pathname,"/gmail/v1/users/me/profile");
  assert.equal(requests[0].url.searchParams.get("fields"),"emailAddress");
  assert.equal(grant.email,email);
  assert.ok(grant.expiresAt > Date.now());
  assert.ok(!JSON.stringify(grant).includes(bearer));
  const rows = await grant.list("عنوان & القراءة", signal());
  assert.equal(rows.length,5);
  assert.equal(rows[0].text,"اسم الطلب\nالمرسل المرسل");
  assert.match(rows[0].detail,/اليوم/);
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE/);
  assert.equal(requests.length,7);
  assert.equal(requests[1].url.searchParams.get("q"),"عنوان & القراءة");
  assert.equal(requests[1].url.searchParams.get("maxResults"),"5");
  for (const { url, options } of requests) {
    assert.equal(url.origin,"https://gmail.googleapis.com");
    assert.ok(!url.href.includes(bearer));
    assert.equal(options.method,"GET");
    assert.equal(options.credentials,"omit");
    assert.equal(options.cache,"no-store");
    assert.equal(options.redirect,"error");
    assert.equal(options.referrerPolicy,"no-referrer");
    assert.equal(options.headers.Authorization,"Bearer "+bearer);
  }
  for (const {url} of requests.slice(2)) {
    assert.equal(url.searchParams.get("format"),"metadata");
    assert.equal(url.searchParams.get("fields"),"id,payload(headers)");
    assert.deepEqual(url.searchParams.getAll("metadataHeaders"),["Subject","From","Date"]);
  }
  grant.close();
  await assert.rejects(grant.list("",signal()), { expired:true });
  assert.equal(requests.length,7);
});

test("Drive escapes search, limits results, ignores foreign links, and rejects invalid file IDs", async t => {
  let key = "a";
  const {requests, calls} = fixture(t, url => url.pathname.endsWith("/about")
    ? Response.json({user:{emailAddress:email}})
    : Response.json({files:Array.from({length:10}, (_, i) => ({
      name:"محضر\n\u200f اجتماع", id:key+i, mimeType:"text/plain", webViewLink:"https://evil.invalid"
    }))}));
  const grant = await connectGoogle("drive",id,signal());
  t.after(grant.close);
  assert.equal(grant.email,email);
  assert.equal(calls[0].scope,scope("drive"));
  assert.equal(requests.length,1);
  assert.equal(requests[0].url.origin,"https://www.googleapis.com");
  assert.equal(requests[0].url.pathname,"/drive/v3/about");
  const rows = await grant.list("O'Neil\\test",signal());
  assert.equal(rows.length,8);
  assert.equal(rows[0].detail,"text/plain");
  assert.equal(rows[0].text,"محضر اجتماع\nhttps://drive.google.com/open?id=a0");
  assert.doesNotMatch(JSON.stringify(rows),/evil/);
  const options = requests[1].url.searchParams;
  assert.equal(options.get("pageSize"),"8");
  assert.ok(options.get("q").endsWith("name contains 'O\\'Neil\\\\test'"));
  key = "../";
  await assert.rejects(grant.list("",signal()),GoogleAccessError);
});

test("invalid client, revoked, denied, popup-blocked and mismatched grants make no API calls", async t => {
  let simulate;
  const {calls, requests} = fixture(t, null, (options, reply) => simulate(options,reply));
  await assert.rejects(connectGoogle("drive",id+".evil.invalid",signal()),GoogleAccessError);
  assert.equal(calls.length,0);
  for (simulate of [
    c => c.callback({error:"access_denied"}),
    c => c.error_callback({type:"popup_closed"}),
    c => c.error_callback({type:"popup_failed_to_open"}),
    (c,r) => c.callback({...r,scope:scope("gmail")}),
    (c,r) => c.callback({...r,scope:c.scope+" "+scope("gmail")}),
    (c,r) => c.callback({...r,expires_in:0}),
    (c,r) => c.callback({...r,access_token:""}),
    () => { throw new Error(bearer); },
  ]) {
    await assert.rejects(connectGoogle("drive",id,signal()), error =>
      error instanceof GoogleAccessError && !error.message.includes(bearer));
  }
  assert.equal(requests.length,0);
});

test("aborting ignores a later successful callback and does not touch Google APIs", async t => {
  let reply;
  const {requests} = fixture(t, null, (opts,r) => { reply = () => opts.callback(r); });
  const ac = new AbortController();
  const connecting = connectGoogle("gmail",id,ac.signal);
  ac.abort();
  reply();
  await assert.rejects(connecting,GoogleAccessError);
  assert.equal(requests.length,0);
});

test("a valid token alone does not prove access and a 401 ends the grant", async t => {
  let profile = {};
  const {requests} = fixture(t, url => url.pathname.endsWith("/profile")
    ? Response.json(profile)
    : new Response(bearer,{status:401}));
  await assert.rejects(connectGoogle("gmail",id,signal()),GoogleAccessError);
  profile = {emailAddress:email};
  const grant = await connectGoogle("gmail",id,signal());
  t.after(grant.close);
  await assert.rejects(grant.list("",signal()),e => e.expired && !e.message.includes(bearer));
  await assert.rejects(grant.list("",signal()),{expired:true});
  assert.equal(requests.length,3);
});

test("aborting an explicit search does not destroy the grant, but closing cancels in-flight reads", async t => {
  const {requests} = fixture(t, (url,options) => url.pathname.endsWith("/about")
    ? Response.json({user:{emailAddress:email}})
    : new Promise((_, reject) => options.signal.addEventListener("abort", () => reject(new Error(bearer)))));
  const grant = await connectGoogle("drive",id,signal());
  t.after(grant.close);
  const ac = new AbortController();
  const first = grant.list("",ac.signal);
  ac.abort();
  await assert.rejects(first, e => e instanceof GoogleAccessError && !e.expired && !e.message.includes(bearer));
  const second = grant.list("",signal());
  grant.close();
  await assert.rejects(second,{expired:true});
  assert.equal(requests.length,3);
});

test("Madar points owners to the Google sheet instead of a project credentials console", () => {
  const read = path => readFileSync(new URL("../../client/src/" + path, import.meta.url),"utf8");
  const dashboard = read("pages/integrations/IntegrationsDashboard.tsx");
  const owner = read("components/OwnerN8nChat.tsx");
  const panel = read("components/EliasGoogle.tsx");
  assert.doesNotMatch(dashboard, /console\.cloud\.google\.com\/apis\/credentials/);
  assert.match(dashboard, /\/admin\/agent-console\?connect=components/);
  assert.match(owner, /accountTarget\(window\.location\.search\) \? "permissions"/);
  assert.match(owner, /<GoogleSessionProvider>[\s\S]*?\{panel && <EliasActions/);
  assert.doesNotMatch(panel, /TemporaryGoogle|connectGoogle|loadGoogleIdentity|\/api\/auth\/owner\/google\/config/);
  assert.match(panel, /<EliasAccounts /);
  assert.match(panel, /\/api\/auth\/owner\/ai\/test/);
  assert.match(panel, /data\?\.verified === true/);
  assert.match(panel, /data\?\.code === "VERIFIED"/);
  assert.match(panel, /!!receipt/);
  assert.doesNotMatch(panel,/localStorage|sessionStorage|postMessage\(|sendBeacon|dangerouslySetInnerHTML|GEMINI_API_KEY|\/api\/owner\/chat/);
  const accounts = read("components/EliasAccounts.tsx");
  assert.match(accounts, /onClick=\{\(\) => void run\("insert"\)\}/);
  assert.match(accounts, /sameConsent\(account, latest, active\)[\s\S]*?onInsert\(draft\.trim\(\)\)/);
});
