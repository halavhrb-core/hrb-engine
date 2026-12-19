import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { REFRESH_CUTOFF_MS, SNAPSHOT_BUDGET_MS } from "../../../../shared/subscriptions-vault";
import { inspectDomain, LIVE_PROBE_HOSTS } from "../connectors/domainAndTlsInspector";
import { readAiUsage } from "../connectors/aiUsageReadConnector";
import { VaultLruCache } from "../connectors/lru-cache";
import { readNamecheap } from "../connectors/namecheapReadConnector";
import {
  executeSubscriptionAction,
  quoteSubscriptionAction,
  signHumanSpendJws,
  UnauthorizedSpendAttempt,
} from "../spendGate";
import { insertVaultItem, listVaultItems, listVaultReceipts, type VaultDb } from "../store";
import { getVaultSnapshot, ingestSignedReceipt, refreshVault, type ExternalCheck } from "../vaultService";

const SECRET = "hrb-vault-spend-jws-secret-32b-min";
const NOW = new Date("2026-12-17T09:00:00.000Z");

let db: VaultDb;
let client: PGlite;

beforeAll(async () => {
  process.env.HRB_VAULT_SPEND_JWS_SECRET = SECRET;
  client = new PGlite();
  const migration = readFileSync(new URL("../../../../drizzle/0073_subscriptions_vault.sql", import.meta.url), "utf8");
  await client.exec(migration);
  db = drizzle(client) as VaultDb;
}, 30_000);

afterAll(async () => {
  await client?.close();
});

function daysFromNow(days: number): Date {
  return new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);
}

async function seedItem(patch: Partial<Parameters<typeof insertVaultItem>[1]> = {}) {
  return insertVaultItem(db, {
    slug: patch.slug ?? `item-${crypto.randomUUID().slice(0, 8)}`,
    provider: patch.provider ?? "cursor",
    title: patch.title ?? "Cursor",
    category: patch.category ?? "plugin",
    billingModel: patch.billingModel ?? "seat",
    status: patch.status ?? "active",
    costAmountMinor: patch.costAmountMinor ?? 1000,
    currency: patch.currency ?? "SAR",
    normalizedMonthlySarHalalas: patch.normalizedMonthlySarHalalas ?? 1000,
    walletBalanceMinor: patch.walletBalanceMinor ?? 0,
    autoRenew: patch.autoRenew ?? true,
    renewalAt: patch.renewalAt === undefined ? daysFromNow(30) : patch.renewalAt,
    targetDomainOrAccount: patch.targetDomainOrAccount ?? null,
    sslStatus: patch.sslStatus ?? "ok",
    sourceType: patch.sourceType ?? "manual_verified",
  });
}

it("returns an aggregated snapshot from cache in under 50ms", async () => {
  await seedItem({ slug: "google-workspace", provider: "google", title: "Google Workspace", category: "google", normalizedMonthlySarHalalas: 10_000, walletBalanceMinor: 5_000, renewalAt: daysFromNow(30), sslStatus: "ok", status: "active" });
  await seedItem({ slug: "claude-team", provider: "anthropic", title: "Claude", category: "ai", normalizedMonthlySarHalalas: 2_500, walletBalanceMinor: 0, renewalAt: daysFromNow(3), sslStatus: "ok", status: "active" });
  await seedItem({ slug: "sentry-org", provider: "sentry", title: "Sentry", category: "infra", normalizedMonthlySarHalalas: 1_500, walletBalanceMinor: 750, renewalAt: daysFromNow(30), sslStatus: "mismatch", status: "payment_declined" });

  const cache = new VaultLruCache();
  let reads = 0;
  const loadItems = async () => {
    reads += 1;
    return listVaultItems(db);
  };
  const warmed = await getVaultSnapshot(db, { cache, now: NOW, loadItems });
  const started = performance.now();
  const snapshot = await getVaultSnapshot(db, { cache, now: NOW, loadItems });
  const elapsed = performance.now() - started;

  expect(elapsed).toBeLessThan(50);
  expect(reads).toBe(1);
  expect(snapshot.cache.source).toBe("memory");
  const rows = await listVaultItems(db);
  const horizon = NOW.getTime() + 7 * 24 * 60 * 60 * 1000;
  const monthly = rows.filter(row => row.status !== "expired").reduce((sum, row) => sum + row.normalizedMonthlySarHalalas, 0);
  const expiring = rows.filter(row => {
    if (!row.renewalAt) return false;
    const at = new Date(row.renewalAt).getTime();
    return at >= NOW.getTime() && at < horizon;
  }).length;
  const wallet = rows.reduce((sum, row) => sum + row.walletBalanceMinor, 0);
  const alerts = rows.filter(row => row.status === "payment_declined" || row.sslStatus === "mismatch").length;
  expect(snapshot.counters.monthlyCommitmentHalalas).toBe(monthly);
  expect(snapshot.counters.expiringWithin7Days).toBe(expiring);
  expect(snapshot.counters.walletBalanceHalalas).toBe(wallet);
  expect(snapshot.counters.alertCount).toBe(alerts);
  expect(snapshot.items.find(item => item.slug === "google-workspace")?.normalizedMonthlySarHalalas).toBe(10_000);
  const claude = snapshot.items.find(item => item.slug === "claude-team");
  expect(claude?.renewalAt).toBeTruthy();
  expect(Date.parse(claude!.renewalAt!) - NOW.getTime()).toBeLessThan(7 * 24 * 60 * 60 * 1000);
  expect(snapshot.items.find(item => item.slug === "sentry-org")?.status).toBe("payment_declined");
  expect(monthly).toBeGreaterThanOrEqual(14_000);
  expect(expiring).toBeGreaterThanOrEqual(1);
  expect(alerts).toBeGreaterThanOrEqual(1);
  expect(warmed.items.length).toBeGreaterThanOrEqual(3);
  expect(snapshot.readBudgetMs).toBe(SNAPSHOT_BUDGET_MS);
});

it("rejects subscribe or renew without a valid JWS, token reuse, and one minor unit over the ceiling", async () => {
  const item = await seedItem({ slug: "spend-target", title: "Spend target" });
  const missing = await quoteSubscriptionAction(db, {
    idempotencyKey: "quote-missing-jws",
    itemId: item.id,
    actionType: "renew",
    quotedAmountMinor: 100,
    maxAllowedMinor: 100,
    currency: "SAR",
    approvedBy: "owner",
  });
  await expect(executeSubscriptionAction(db, {
    token: "",
    idempotencyKey: missing.idempotencyKey,
    amountMinor: 100,
  })).rejects.toBeInstanceOf(UnauthorizedSpendAttempt);

  const quoted = await quoteSubscriptionAction(db, {
    idempotencyKey: "quote-reuse-jws",
    itemId: item.id,
    actionType: "subscribe",
    quotedAmountMinor: 100,
    maxAllowedMinor: 100,
    currency: "SAR",
    approvedBy: "owner",
  });
  const token = await signHumanSpendJws({
    idempotencyKey: quoted.idempotencyKey,
    itemId: item.id,
    actionType: "subscribe",
    maxAllowedMinor: 100,
    approvedBy: "owner",
  });
  const executed = await executeSubscriptionAction(db, {
    token,
    idempotencyKey: quoted.idempotencyKey,
    amountMinor: 100,
  });
  expect(executed.status).toBe("EXECUTED");
  await expect(executeSubscriptionAction(db, {
    token,
    idempotencyKey: quoted.idempotencyKey,
    amountMinor: 100,
  })).rejects.toMatchObject({ code: "UNAUTHORIZED_SPEND_ATTEMPT", reason: "TOKEN_REUSED" });

  const ceiling = await quoteSubscriptionAction(db, {
    idempotencyKey: "quote-over-ceiling",
    itemId: item.id,
    actionType: "renew",
    quotedAmountMinor: 100,
    maxAllowedMinor: 100,
    currency: "SAR",
    approvedBy: "owner",
  });
  const ceilingToken = await signHumanSpendJws({
    idempotencyKey: ceiling.idempotencyKey,
    itemId: item.id,
    actionType: "renew",
    maxAllowedMinor: 100,
    approvedBy: "owner",
  });
  await expect(executeSubscriptionAction(db, {
    token: ceilingToken,
    idempotencyKey: ceiling.idempotencyKey,
    amountMinor: 101,
  })).rejects.toMatchObject({ code: "UNAUTHORIZED_SPEND_ATTEMPT", reason: "AMOUNT_OVER_CEILING" });
});

it("detects a certificate hostname mismatch for HRB.it.com and HalaVHRB.com", async () => {
  const mismatched = {
    subject: { CN: "evil.example" },
    subjectaltname: "DNS:evil.example",
    valid_to: "Dec 31 2030 00:00:00 GMT",
  };
  const connect = async () => ({ certificate: mismatched });
  const lookup = async () => [{ address: "192.0.2.20" }];
  for (const hostname of ["HRB.it.com", "HalaVHRB.com"] as const) {
    const inspection = await inspectDomain(hostname, { timeoutMs: 10_000, lookup, connect });
    expect(inspection.hostnameMatch).toBe(false);
    expect(inspection.status).toBe("HOSTNAME_MISMATCH");
    expect(inspection.cutoffMs).toBe(4000);
    expect(inspection.addresses).toEqual(["192.0.2.20"]);
    expect(inspection.connected).toBe(true);
  }
  const match = await inspectDomain("HalaVHRB.com", {
    lookup,
    connect: async () => ({
      certificate: {
        subject: { CN: "HalaVHRB.com" },
        subjectaltname: "DNS:HalaVHRB.com",
        valid_to: "Dec 31 2030 00:00:00 GMT",
      },
    }),
  });
  expect(match.hostnameMatch).toBe(true);
  expect(match.status).toBe("OK");
  const sanOverridesCn = await inspectDomain("HRB.it.com", {
    lookup,
    connect: async () => ({
      certificate: {
        subject: { CN: "HRB.it.com" },
        subjectaltname: "DNS:other.example",
        valid_to: "Dec 31 2030 00:00:00 GMT",
      },
    }),
  });
  expect(sanOverridesCn.hostnameMatch).toBe(false);
  expect(sanOverridesCn.status).toBe("HOSTNAME_MISMATCH");
  expect(LIVE_PROBE_HOSTS).toEqual(["HalaVHRB.com", "HRB.it.com"]);
});

it.skipIf(process.env.HRB_VAULT_ALLOW_LIVE_DNS !== "1")("probes HalaVHRB.com and HRB.it.com when live DNS is allowed", async () => {
  for (const hostname of LIVE_PROBE_HOSTS) {
    const inspection = await inspectDomain(hostname);
    expect(inspection.cutoffMs).toBeLessThanOrEqual(4000);
    expect(["OK", "HOSTNAME_MISMATCH", "CERT_EXPIRED", "TIMEOUT_FALLBACK", "BLOCKED"]).toContain(inspection.status);
  }
}, 15_000);

it("aborts a connector that hangs for 60s and returns the cached payload in under 5s", async () => {
  const item = await seedItem({ slug: "hang-target", title: "Cached renewal", normalizedMonthlySarHalalas: 4_200 });
  const cache = new VaultLruCache();
  await getVaultSnapshot(db, { cache, now: NOW });
  let aborted = false;
  const checks: ExternalCheck[] = [{
    name: "hung-connector",
    run: signal => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve({
        status: "OK",
        latencyMs: 60_000,
        httpStatus: 200,
        reason: null,
        errorFingerprint: null,
        rawHash: "should-not-finish",
        connected: true,
        itemId: item.id,
      }), 60_000);
      signal.addEventListener("abort", () => {
        aborted = true;
        clearTimeout(timer);
        reject(new DOMException("aborted", "AbortError"));
      }, { once: true });
    }),
  }];
  const started = performance.now();
  const payload = await refreshVault(db, { cache, now: NOW, checks, timeoutMs: 60_000 });
  const elapsed = performance.now() - started;

  expect(elapsed).toBeLessThan(5_000);
  expect(aborted).toBe(true);
  expect(payload.items.some(row => row.id === item.id)).toBe(true);
  expect(payload.checks[0]?.status).toBe("TIMEOUT_FALLBACK");
  expect(payload.checks[0]?.cutoffMs).toBe(REFRESH_CUTOFF_MS);
  expect(payload.checks[0]?.errorFingerprint).toMatch(/^[a-f0-9]{16}$/);
  expect(payload.checks[0]?.reason).toContain(String(REFRESH_CUTOFF_MS));
  const receipts = await listVaultReceipts(db);
  expect(receipts.some(row => row.checkStatus === "TIMEOUT_FALLBACK")).toBe(true);
}, 15_000);

it("records a repeated connector result without failing the next refresh", async () => {
  const cache = new VaultLruCache();
  const checks: ExternalCheck[] = [{
    name: "namecheap",
    run: async () => ({
      status: "BLOCKED_MISSING_ENV",
      latencyMs: 1,
      httpStatus: null,
      reason: "BLOCKED_MISSING_ENV:NAMECHEAP_API_KEY",
      errorFingerprint: "abc123abc123abcd",
      rawHash: "same-missing-env-hash",
      connected: false,
      itemId: null,
    }),
  }];
  const first = await refreshVault(db, { cache, now: NOW, checks });
  const second = await refreshVault(db, { cache, now: NOW, checks });
  expect(first.checks[0]?.status).toBe("BLOCKED_MISSING_ENV");
  expect(second.checks[0]?.status).toBe("BLOCKED_MISSING_ENV");
  expect(second.items.length).toBeGreaterThan(0);
});

it("blocks Namecheap and AI reads when env keys are missing and does not invent a balance", async () => {
  let called = 0;
  const namecheap = await readNamecheap({
    env: {},
    fetchImpl: async () => {
      called += 1;
      throw new Error("network");
    },
  });
  expect(namecheap.status).toBe("BLOCKED_MISSING_ENV");
  expect(namecheap.connected).toBe(false);
  expect(namecheap.balance).toBeNull();
  expect(namecheap.reason).toContain("NAMECHEAP_API_KEY");
  expect(called).toBe(0);

  const ai = await readAiUsage({
    env: {},
    fetchImpl: async () => {
      called += 1;
      throw new Error("network");
    },
  });
  expect(ai.status).toBe("BLOCKED_MISSING_ENV");
  expect(ai.connected).toBe(false);
  expect(ai.providers.map(row => row.balance)).toEqual([null, null, null, null]);
  expect(called).toBe(0);
});

it("deduplicates a signed receipt webhook by raw hash", async () => {
  const secret = "vault-webhook-secret";
  const raw = JSON.stringify({
    provider: "cursor",
    slug: "cursor-team",
    renewalAt: "2026-12-24T00:00:00.000Z",
    costAmountMinor: 12999,
    currency: "SAR",
    normalizedMonthlySarHalalas: 12999,
    invoiceId: "inv-cursor-1",
  });
  const header = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
  const first = await ingestSignedReceipt(db, raw, header, secret, new VaultLruCache());
  const second = await ingestSignedReceipt(db, raw, header, secret, new VaultLruCache());
  expect(first.status).toBe("OK");
  expect(second.status).toBe("DUPLICATE");
  const rows = await listVaultItems(db);
  expect(rows.filter(row => row.slug === "cursor-team")).toHaveLength(1);
});

it("aborts a snapshot read that exceeds the 150ms budget", async () => {
  const cache = new VaultLruCache();
  const started = performance.now();
  const payload = await getVaultSnapshot(db, {
    cache,
    now: NOW,
    loadItems: signal => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve([]), 60_000);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("aborted", "AbortError"));
      }, { once: true });
    }),
  });
  expect(performance.now() - started).toBeLessThan(400);
  expect(payload.checks[0]?.status).toBe("TIMEOUT_FALLBACK");
  expect(payload.checks[0]?.cutoffMs).toBe(SNAPSHOT_BUDGET_MS);
  expect(payload.readBudgetMs).toBe(SNAPSHOT_BUDGET_MS);
});
