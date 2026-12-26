import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { SERVICES } from "../shared/office-services.mjs";

const script = fileURLToPath(new URL("./build-office-showcase.mjs", import.meta.url));
function fixture(t) {
  const tmp = mkdtempSync(join(tmpdir(), "hrb-office-public-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const dest = join(tmp, "office");
  const run = (env = {}) => spawnSync(process.execPath, [script, dest], {
    env: { HRB_RUNTIME_ZONE: "showcase", ...env }, encoding: "utf8",
  });
  return { dest, run, read: () => readFileSync(join(dest, "index.html"), "utf8") };
}

test("renders all forty catalog entries once, five groups, no external source links or forms", t => {
  const { dest, run, read } = fixture(t);
  const result = run({ HRB_SOVEREIGN_INTAKE_URL: "https://invalid.example/?bad=1", HRB_BRAND: "hidden-identifier" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(dest), ["index.html"]);
  const html = read();
  const proof = JSON.parse(result.stdout);
  assert.equal(proof.sha256, createHash("sha256").update(html).digest("hex"));
  assert.equal(proof.services, 40);
  assert.equal(proof.categories, 5);
  assert.equal(proof.intakeLink, false);
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /@media\(max-width:650px\)/);
  const ids = Array.from(html.matchAll(/<li id="service-([^"]+)"/g), m => m[1]);
  assert.equal(ids.length, 40);
  assert.deepEqual(ids.sort(), SERVICES.map(row => row.id).sort());
  for (const { title } of SERVICES) assert.ok(html.includes(title), title);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes('id="' + id + '"'));
  assert.doesNotMatch(html, /https?:|hidden-identifier|<script|<img|<form|<input|textarea|<iframe|contenteditable|@import|url\(|\son\w+=/i);
});

test("validates exact inline CSS hash and restrictive CSP", t => {
  const { run, read } = fixture(t);
  assert.equal(run().status, 0);
  const html = read();
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const expected = createHash("sha256").update(style).digest("base64");
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  for (const rule of ["default-src", "connect-src", "form-action", "base-uri", "object-src", "script-src"])
    assert.ok(policy.includes(rule + " 'none'"));
  assert.ok(policy.includes("style-src 'sha256-" + expected + "'"));
  assert.doesNotMatch(policy, /unsafe-|\*/);
});

test("a verified build includes only the pinned CRM URL with no referrer, query or identifier", t => {
  const { run, read } = fixture(t);
  const result = run({ HRB_SOVEREIGN_INTAKE_VERIFIED: "true", HRB_SOVEREIGN_INTAKE_URL: "https://invalid.example" });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).intakeLink, true);
  const html = read();
  assert.deepEqual(html.match(/https?:[^"]+/g), ["https://hrb.it.com/crm"]);
  assert.ok(html.includes('rel="noreferrer noopener" referrerpolicy="no-referrer"'));
  assert.doesNotMatch(html, /<form|<input|<script/i);
  assert.notEqual(run().status, 0, "must not mix a prior release into a new output");
  assert.equal(read(), html);
});

test("truthy strings do not open the intake link", t => {
  for (const value of ["1", "TRUE", "yes", "true "]) {
    const { run, read } = fixture(t);
    assert.equal(run({ HRB_SOVEREIGN_INTAKE_VERIFIED: value }).status, 0);
    assert.doesNotMatch(read(), /https?:/);
  }
});

test("rejects missing or different zones even when the intake flag is set", t => {
  const { run, dest } = fixture(t);
  for (const zone of [undefined, "control", "sovereign", "Showcase", "showcase "]) {
    const result = run({ HRB_RUNTIME_ZONE: zone, HRB_SOVEREIGN_INTAKE_VERIFIED: "true" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /SHOWCASE_ZONE_REQUIRED/);
    assert.equal(existsSync(dest), false);
  }
});

test("rejects DB bindings before writing, never prints values", t => {
  const { run, dest } = fixture(t);
  for (const name of ["DATABASE_URL", "REDIS_URL", "PGPASSWORD", "PGUSER", "PGHOST", "POSTGRES_URL", "HRB_DB_HOST", "SYNC_DATABASE_URL", "database_url"]) {
    const result = run({ [name]: name === "REDIS_URL" ? "" : "must-not-leak", HRB_SOVEREIGN_INTAKE_VERIFIED: "true" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /SHOWCASE_DATABASE_BINDING/);
    assert.doesNotMatch(result.stderr + result.stdout, /must-not-leak/);
    assert.equal(existsSync(dest), false);
  }
});
