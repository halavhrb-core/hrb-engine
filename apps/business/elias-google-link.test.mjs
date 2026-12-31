import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readLink, startLink, listLinkedItems, disconnectLink, LinkError,
} from "../../client/src/components/eliasGoogleLink.ts";
import { authorizationUrl } from "../../server/auth/eliasGoogleProvider.ts";

const base = "/api/auth/owner/google/link";
const signal = () => new AbortController().signal;
const version = "485b086d-4c86-4261-afb0-69c13e67cc29";
const account = { configured: true, connected: true, email: "sample@example.invalid", version };
const consent = authorizationUrl("12345-test.apps.googleusercontent.com", "synthetic-state", "a".repeat(43));

function transport(t, respond) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path, opts) => {
    assert.equal(opts.credentials, "same-origin");
    assert.equal(opts.mode, "same-origin");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.cache, "no-store");
    if (path === base) {
      assert.equal(opts.method, "GET");
      assert.equal(opts.body, undefined);
    } else {
      assert.equal(opts.method, "POST");
      assert.deepEqual(opts.headers, { "Content-Type": "application/json", "X-HRB-Google": "1" });
    }
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ path, body });
    return respond(path, body);
  });
  return calls;
}

test("reopening restores a paired connection using status only and retains no credentials", async t => {
  const calls = transport(t, () => Response.json({ ...account, unexpected: "ignored" }));
  assert.deepEqual(await readLink(signal()), account);
  assert.deepEqual(await readLink(signal()), account);
  assert.deepEqual(calls.map(c => c.path), [base, base]);
});

test("incomplete or contradictory status never reports a valid grant", async t => {
  let payload;
  transport(t, () => Response.json(payload));
  for (const bad of [{}, { ...account, version: "" }, { ...account, email: "bad" },
    { ...account, configured: false }, { connected: false }]) {
    payload = bad;
    await assert.rejects(readLink(signal()), LinkError);
  }
  for (const configured of [true, false]) {
    payload = { configured, connected: false };
    assert.deepEqual(await readLink(signal()), payload);
  }
});

test("one start accepts the server's PKCE URL with only the two read-only permissions", async t => {
  let url = consent;
  const calls = transport(t, () => Response.json({ url }));
  assert.equal(await startLink(signal()), consent);
  assert.deepEqual(calls, [{ path: base + "/start", body: {} }]);
  for (url of ["not a url", consent.replace("accounts.google.com", "accounts.google.com.invalid"),
    consent.replace("https:", "http:"), consent.replace("/v2/auth", "/v2/oauth"),
    consent.replace("S256", "plain"), consent.replace("drive.readonly", "drive"),
    consent.replace("hrb.it.com", "other.invalid"), consent.replace("offline", "online"),
    consent + "&scope=other", consent + "#abc", consent.replace("scopes=false", "scopes=true")]) {
    await assert.rejects(startLink(signal()), LinkError);
  }
});

test("list uses the confirmed version, bounds the query and rebuilds canonical Drive links", async t => {
  const item = { id: "doc-1", title: "Test\u202e report", detail: "", text: "https://example.invalid", hidden: true };
  const calls = transport(t, () => Response.json({ items: [item] }));
  assert.deepEqual(await listLinkedItems("drive", "a".repeat(195), version, signal()), [{
    id: item.id, title: "Test report", detail: "", text: "Test report\nhttps://drive.google.com/open?id=doc-1",
  }]);
  assert.deepEqual(calls, [{ path: base + "/list", body: { service: "drive", query: "a".repeat(160), version } }]);
  item.id = "../bad";
  await assert.rejects(listLinkedItems("drive", "", version, signal()), LinkError);
});

test("Gmail retains only visible fields and never submits a draft", async t => {
  const item = { id: "m", title: "Subject", detail: "Sender", text: "Subject", body: "private" };
  const calls = transport(t, () => Response.json({ items: Array(9).fill(item) }));
  const items = await listLinkedItems("gmail", "شخص", version, signal());
  assert.equal(items.length, 5);
  assert.deepEqual(items[0], { id: "m", title: "Subject", detail: "Sender", text: "Subject" });
  assert.deepEqual(calls, [{ path: base + "/list", body: { service: "gmail", query: "شخص", version } }]);
});

test("only an explicit local disconnect with a valid version and receipt succeeds", async t => {
  let disconnected = false;
  const calls = transport(t, () => Response.json({ disconnected }));
  await assert.rejects(disconnectLink("", signal()), LinkError);
  await assert.rejects(listLinkedItems("other", "", version, signal()), LinkError);
  assert.equal(calls.length, 0);
  await assert.rejects(disconnectLink(version, signal()), LinkError);
  disconnected = true;
  await disconnectLink(version, signal());
  assert.deepEqual(calls[1], { path: base + "/disconnect", body: { version } });
});

test("stale, unavailable and unauthorised responses stay distinct without leaking upstream detail", async t => {
  let status;
  const calls = transport(t, () => Response.json({ error: "sensitive" }, { status }));
  for (status of [401, 403, 409, 429, 503]) {
    await assert.rejects(listLinkedItems("gmail", "", version, signal()),
      error => error instanceof LinkError && error.status === status && !error.message.includes("sensitive"));
  }
  assert.equal(calls.length, 5);
});

test("late replies after page exit cannot restore account state", async t => {
  const abort = new AbortController();
  transport(t, () => { abort.abort(); return Response.json(account); });
  await assert.rejects(readLink(abort.signal), { name: "AbortError" });
});
