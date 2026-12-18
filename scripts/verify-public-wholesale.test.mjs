import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign, verify } from "node:crypto";
import {
  chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./verify-public-wholesale.mjs", import.meta.url));
const pem = key => key.export({ format: "pem", type: "pkcs8" });
const utc = offset => new Date(Date.now() + offset).toISOString();

function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "hrb-public-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const adapter = generateKeyPairSync("ed25519");
  const producer = generateKeyPairSync("ed25519");
  const file = join(base, "feed.json"), output = join(base, "batch", "quotes.json");
  const secret = join(base, "producer.pem"), policy = join(base, "policy.json");
  const grant = {
    vendor: "fixture", channel: "wholesale", validUntil: utc(60_000), gtins: ["4006381333931"],
    publicKeyPem: adapter.publicKey.export({ type: "spki", format: "pem" }),
  };
  const quote = { gtin: grant.gtins[0], unit: "piece", currency: "SAR", unitPrice: "10.25", observedAt: utc(-2500) };
  const feed = { vendor: grant.vendor, channel: grant.channel, quotes: [quote] };
  const prepare = (changes = {}, permission = {}) => {
    writeFileSync(policy, JSON.stringify({ ...grant, ...permission }), { mode: 0o600 });
    const payload = Buffer.from(JSON.stringify({ ...feed, ...changes }));
    writeFileSync(file, payload);
    writeFileSync(file + ".sig", sign(null, payload, adapter.privateKey).toString("base64"));
  };
  writeFileSync(secret, pem(producer.privateKey), { mode: 0o600 });
  prepare();
  const run = extra => spawnSync(process.execPath, [script], { encoding: "utf8", env: {
    HRB_RUNTIME_ZONE: "control", HRB_WHOLESALE_ALLOWLIST_FILE: policy, HRB_WHOLESALE_FEED_FILE: file,
    HRB_QUOTES_SIGNING_KEY_FILE: secret, HRB_VERIFIED_QUOTES_FILE: output, ...extra,
  } });
  const reject = extra => {
    const p = run(extra);
    assert.equal(p.status, 1);
    assert.equal(p.stdout, "");
    assert.equal(p.stderr, "WHOLESALE_REJECTED\n");
    assert.equal(existsSync(dirname(output)), false);
    assert.equal(readdirSync(base).some(f => f.startsWith(".wholesale-")), false);
  };
  return { adapter, producer, quote, file, output, policy, secret, prepare, run, reject };
}

test("signs only the public, authorized projection, exactly as the sovereign reader expects", t => {
  const { output, run, file, producer, quote } = fixture(t);
  const p = run();
  assert.equal(p.status, 0, p.stderr);
  const raw = readFileSync(output), sig = readFileSync(output + ".sig", "base64");
  const decoded = Buffer.from(readFileSync(output + ".sig", "utf8"), "base64");
  const sourceSha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  assert.deepEqual(JSON.parse(p.stdout), { status: "SIGNED", count: 1, sourceSha256 });
  assert.deepEqual(JSON.parse(raw), { schema: "HRB_WHOLESALE_V1", producer: "market-research", quotes: [{ ...quote, sourceSha256 }] });
  assert.ok(verify(null, raw, producer.publicKey, decoded));
  assert.ok(!verify(null, Buffer.concat([raw, Buffer.from(" ")]), producer.publicKey, decoded));
  for (const path of [output, output + ".sig", dirname(output)]) assert.equal(statSync(path).mode & 0o077, 0);
  assert.equal(run().status, 1);
  assert.deepEqual(readFileSync(output), raw);
  assert.equal(readFileSync(output + ".sig", "base64"), sig);
});

test("wrong runtime or even an empty protected binding blocks all output", t => {
  const { reject } = fixture(t);
  for (const env of [{ HRB_RUNTIME_ZONE: "showcase" }, { HRB_RUNTIME_ZONE: "sovereign" },
    { DATABASE_URL: "" }, { HRB_REDIS_URL: "sentinel" }, { PGPASSWORD: "sentinel" },
    { HRB_CPANEL_MCP_TOKEN: "sentinel" }]) reject(env);
});

test("requires both a current independent policy and an authentic feed", t => {
  const { file, prepare, reject } = fixture(t);
  unlinkSync(file + ".sig");
  reject();
  prepare();
  writeFileSync(file, readFileSync(file, "utf8").replace("10.25", "10.75"));
  reject();
  prepare({ vendor: "other" }); reject();
  prepare({ channel: "retail" }); reject();
  prepare({}, { validUntil: utc(-60000) }); reject();
  prepare({}, { gtins: ["96385074"] }); reject();
});

test("rejects bad check digits, private fields, stale or ambiguous observations and incompatible prices", t => {
  const { quote, prepare, reject } = fixture(t);
  for (const row of [{ gtin: "4006381333930" }, { gtin: "00000000" }, { tenant_id: "sentinel" },
    { currency: "USD" }, { unit: "box" }, { observedAt: utc(-86_405_000) }, { observedAt: utc(60000) },
    { unitPrice: "0.00" }, { unitPrice: "10.256" }, { unitPrice: 10.25 }]) {
    prepare({ quotes: [{ ...quote, ...row }] }, row.gtin ? { gtins: [row.gtin] } : {});
    reject();
  }
  prepare({ quotes: [quote, quote] }); reject();
  prepare({ quotes: [] }); reject();
  prepare({ private: "sentinel" }); reject();
});

test("the adapter cannot sign as the producer, secret paths cannot be shared or linked", t => {
  const { secret, adapter, reject, file, policy } = fixture(t);
  chmodSync(secret, 0o644); reject();
  chmodSync(secret, 0o600);
  chmodSync(policy, 0o666); reject();
  chmodSync(policy, 0o600);
  symlinkSync(file, file + ".link"); reject({ HRB_WHOLESALE_FEED_FILE: file + ".link" });
  writeFileSync(secret, pem(adapter.privateKey)); reject();
});
