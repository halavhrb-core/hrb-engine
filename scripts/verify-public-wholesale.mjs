// Offline producer. Never sign search results, offers, aggregate indices or tenant data.
// A trusted operator provisions HRB_WHOLESALE_ALLOWLIST_FILE and the private
// HRB_QUOTES_SIGNING_KEY_FILE separately from the adapter's HRB_WHOLESALE_FEED_FILE.
// The adapter supplies a detached Ed25519 signature, base64, in <feed>.sig.
// HRB_VERIFIED_QUOTES_FILE must be /private-spool/<new-batch>/quotes.json.
// Transfer only that batch to the reader, which pins the producer public key.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import {
  closeSync, constants, existsSync, fstatSync, fsyncSync, lstatSync, mkdtempSync,
  openSync, readSync, realpathSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { z } from "zod";

const limit = 2_000_000;
const vendor = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);
const gtin = z.string().regex(/^(?:\d{8}|\d{12,14})$/).refine(code =>
  !/^0+$/.test(code) &&
  [...code].reverse().reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0
);
const authorization = z.strictObject({
  vendor, channel: z.literal("wholesale"), validUntil: z.iso.datetime(),
  gtins: z.array(gtin).min(1).max(5000),
  publicKeyPem: z.string().startsWith("-----BEGIN PUBLIC KEY-----").max(1024),
});
const feed = z.strictObject({
  vendor, channel: z.literal("wholesale"),
  quotes: z.array(z.strictObject({
    gtin, currency: z.literal("SAR"), unit: z.literal("piece"),
    unitPrice: z.string().regex(/^(0|[1-9]\d{0,11})\.\d{2}$/).refine(s => s !== "0.00"),
    observedAt: z.iso.datetime(),
  })).min(1).max(5000),
});

function requireSafe(condition) {
  if (!condition) throw new Error("WHOLESALE_REJECTED");
}

// Inputs cannot redirect reads through symlinks, devices or named pipes.
function readLocal(file, max, kind = "feed") {
  requireSafe(isAbsolute(file) && realpathSync(file) === file);
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    requireSafe(stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= max);
    if (kind !== "feed") {
      requireSafe([0, process.getuid()].includes(stat.uid) && !(stat.mode & 0o022));
      if (kind === "private") requireSafe(!(stat.mode & 0o077));
    }
    const bytes = Buffer.alloc(stat.size + 1);
    requireSafe(readSync(fd, bytes, 0, bytes.length, 0) === stat.size);
    return bytes.subarray(0, stat.size);
  } finally { closeSync(fd); }
}

function syncDir(dir) {
  const fd = openSync(dir, constants.O_RDONLY | constants.O_DIRECTORY);
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

// One directory rename publishes both files. Never overwrite a previous batch.
function publish(output, bytes, signature) {
  const batch = dirname(output);
  const spool = dirname(batch);
  const st = lstatSync(spool);
  requireSafe(isAbsolute(output) && basename(output) === "quotes.json" &&
    realpathSync(spool) === spool && st.isDirectory() && st.uid === process.getuid() &&
    !(st.mode & 0o077) && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(basename(batch)) &&
    output === join(spool, basename(batch), "quotes.json") && !existsSync(batch));
  const stage = mkdtempSync(join(spool, ".wholesale-"));
  try {
    for (const [name, data] of [["quotes.json", bytes], ["quotes.json.sig", signature]]) {
      writeFileSync(join(stage, name), data, { mode: 0o600, flag: "wx", flush: true });
    }
    syncDir(stage);
    renameSync(stage, batch);
    syncDir(spool);
  } catch (error) {
    rmSync(stage, { force: true, recursive: true });
    throw error;
  }
}

function produce() {
  const env = process.env;
  const forbidden = /(?:^|_)(?:SOVEREIGN|DATABASE|DB|POSTGRES(?:QL)?|REDIS|PG(?:HOST|PORT|USER|PASSWORD|DATABASE|SERVICE|PASSFILE|URL)?|CPANEL|ONEMCP)(?:_|$)/i;
  requireSafe(env.HRB_RUNTIME_ZONE === "control" && typeof process.getuid === "function" &&
    !Object.keys(env).some(k => forbidden.test(k)));
  const policy = authorization.parse(JSON.parse(readLocal(env.HRB_WHOLESALE_ALLOWLIST_FILE, 250_000, "policy")));
  const approved = new Set(policy.gtins);
  const adapterKey = createPublicKey(policy.publicKeyPem);
  const input = readLocal(env.HRB_WHOLESALE_FEED_FILE, limit);
  const signature = readLocal(env.HRB_WHOLESALE_FEED_FILE + ".sig", 128).toString("utf8").trim();
  requireSafe(adapterKey.asymmetricKeyType === "ed25519" && /^[A-Za-z0-9+/]{86}==$/.test(signature) &&
    verify(null, input, adapterKey, Buffer.from(signature, "base64")));
  const data = feed.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(input)));
  const now = Date.now();
  requireSafe(data.vendor === policy.vendor && now < Date.parse(policy.validUntil));
  const seen = new Set();
  const sourceSha256 = createHash("sha256").update(input).digest("hex");
  const quotes = data.quotes.map(q => {
    const age = now - Date.parse(q.observedAt);
    requireSafe(approved.has(q.gtin) && !seen.has(q.gtin) && age >= 0 && age <= 86_400_000);
    seen.add(q.gtin);
    return { ...q, sourceSha256 };
  });
  const bytes = Buffer.from(JSON.stringify({ schema: "HRB_WHOLESALE_V1", producer: "market-research", quotes }));
  requireSafe(bytes.length <= limit);
  const key = createPrivateKey(readLocal(env.HRB_QUOTES_SIGNING_KEY_FILE, 4096, "private"));
  requireSafe(key.asymmetricKeyType === "ed25519" && !createPublicKey(key).equals(adapterKey));
  publish(env.HRB_VERIFIED_QUOTES_FILE, bytes, sign(null, bytes, key).toString("base64"));
  return { status: "SIGNED", count: quotes.length, sourceSha256 };
}

try { console.log(JSON.stringify(produce())); }
catch {
  // Never print validation values, filenames, stack traces or private key material.
  console.error("WHOLESALE_REJECTED");
  process.exitCode = 1;
}
