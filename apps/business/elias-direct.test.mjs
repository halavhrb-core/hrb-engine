import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  accountTarget,
  hasDedicatedCard,
  RequestFailure,
} from "../../client/src/components/eliasAccountsApi.ts";
import { snapConsentPage, snapProfile } from "../../client/src/components/eliasSnapApi.ts";
const read = (name) => readFileSync(new URL("../../client/src/" + name + ".tsx", import.meta.url), "utf8");

test("only exact Madar targets open the owner sheet, and its directory cannot duplicate them", () => {
  for (const id of ["drive", "gmail", "google", "microsoft", "snapchat", "google_maps", "components"])
    assert.equal(accountTarget("?connect=" + id), id);
  for (const input of [
    "",
    "?connect=drive&connect=snapchat",
    "?connect=drive.evil",
    "?connect=maps&connect=maps",
  ])
    assert.equal(accountTarget(input), undefined);
  for (const id of ["Drive", "google_maps", "Snapchat"]) assert.equal(hasDedicatedCard(id), true);
  assert.doesNotMatch(read("components/EliasActions"), /ServiceDirectory|integrations\.catalog/);
  const ui = read("components/EliasAccounts");
  assert.match(ui, /target === "drive" \? "files"/);
  assert.match(ui, /preferred\s+\? \[preferred, \.\.\.services\.filter/);
  assert.match(ui, /requested\.map\(\(service\)[\s\S]*?run\("connect", \[service\]\)/);
  assert.match(ui, /granted\.includes\(service\)[\s\S]*?run\("list", service\)/);
  const dashboard = read("pages/integrations/IntegrationsDashboard");
  assert.match(dashboard, /catalogOnly && \(connectorId === "snapchat" \|\| connectorId === "google_maps"\)/);
  assert.match(dashboard, /Navigate replace to=\{"\/admin\/agent-console\?connect=" \+ connectorId/);
});

test("only a scoped, one-time Snap server redirect is accepted", () => {
  const base = "https://accounts.snapchat.com/accounts/oauth2/auth?";
  const params = new URLSearchParams({
    client_id: "fixture",
    response_type: "code",
    scope: ["external_id", "display_name"]
      .map((k) => "https://auth.snapchat.com/oauth2/api/user." + k)
      .join(" "),
    state: "elias1_" + "b".repeat(43),
    code_challenge: "c".repeat(43),
    code_challenge_method: "S256",
    redirect_uri: "https://hrb.it.com/api/auth/owner/snapchat/callback",
  });
  const address = base + params;
  assert.equal(snapConsentPage(address), address);
  for (const bad of [
    address + "&state=second",
    address + "&extra=x",
    address + "#fragment",
    address.replace("snapchat.com", "snapchat.com.invalid"),
    address.replace("S256", "plain"),
    address.replace("external_id", "friends"),
    address.replace("hrb.it.com", "other.invalid"),
    address.replace("elias1_", "other_"),
    "https://www.snapchat.com",
    null,
  ])
    assert.throws(() => snapConsentPage(bad), RequestFailure);
});

test("provider returns and redirects cannot manufacture a connected profile", () => {
  const version = "485b086d-4c86-4261-afb0-69c13e67cc29";
  const account = { state: "connected", displayName: "اختبار", version };
  assert.deepEqual(snapProfile({ ...account, private: "unused" }), account);
  for (const patch of [
    { state: "linked" },
    { displayName: "" },
    { version: "" },
    { displayName: "x\u202ey" },
  ])
    assert.throws(() => snapProfile({ ...account, ...patch }), RequestFailure);
  assert.deepEqual(snapProfile({ ...account, state: "disconnected" }), { state: "disconnected" });
  assert.deepEqual(snapProfile({ ...account, state: "expired" }), { state: "expired", version });
});

test("the Maps service is opt-in, inline and independent of personal OAuth", () => {
  const all = read("components/EliasServices");
  const maps = all.slice(all.indexOf("export function MapsService("));
  assert.match(maps, /useState\(false\)/);
  assert.match(maps, /open && <MapView|open && \(\s*<MapView/);
  assert.match(maps, /map\.addListener\(\s*"click"[\s\S]*?Number\.isFinite\(lat\)[\s\S]*?Number\.isFinite\(lng\)/);
  assert.match(maps, /onMapUnavailable=\{resetSelection\}/);
  assert.match(maps, /point &&[\s\S]*?fits \? \([\s\S]*?onClick=\{\(\) => \{[\s\S]*?onInsert\(text\)/);
  assert.doesNotMatch(maps, /accountCall|location\.assign|geolocation|href=|متصل/);
  assert.doesNotMatch(
    all,
    /localStorage|sessionStorage|access_token|refresh_token|client_secret|postMessage|dangerouslySetInnerHTML/,
  );
});
