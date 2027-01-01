import { randomUUID } from "node:crypto";
import {
  REFRESH_CUTOFF_MS,
  SNAPSHOT_BUDGET_MS,
  formatSarFromHalalas,
  type VaultCheckView,
  type VaultPayload,
} from "../../../shared/subscriptions-vault";
import { CutoffError, raceCutoff, refreshCapMs, snapshotBudgetMs } from "./circuit";
import { readAiUsage } from "./connectors/aiUsageReadConnector";
import { inspectDomain } from "./connectors/domainAndTlsInspector";
import { VaultLruCache } from "./connectors/lru-cache";
import { readNamecheap } from "./connectors/namecheapReadConnector";
import { inspectReceiptWebhook } from "./connectors/receiptWebhookIngestor";
import { fingerprint, sha256 } from "./fingerprint";
import {
  findReceiptByHash,
  insertSyncReceipt,
  listVaultItems,
  listVaultReceipts,
  toItemView,
  updateItemProbe,
  upsertReceiptItem,
  type VaultDb,
} from "./store";
import type { SubscriptionItemRow } from "./schema";

const CACHE_KEY = "vault:snapshot";
let sharedCache: VaultLruCache | null = null;

export function sharedVaultCache(): VaultLruCache {
  sharedCache ??= new VaultLruCache();
  return sharedCache;
}

export interface ExternalCheck {
  name: string;
  run: (signal: AbortSignal) => Promise<{
    status: VaultCheckView["status"];
    latencyMs: number;
    httpStatus: number | null;
    reason: string | null;
    errorFingerprint: string | null;
    rawHash: string;
    connected: boolean;
    itemId?: string | null;
    sslStatus?: string | null;
  }>;
}

function isDomain(value: string | null): value is string {
  return Boolean(value && /^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value) && !value.includes("@"));
}

function emptyPayload(now: Date): VaultPayload {
  return {
    generatedAt: now.toISOString(),
    counters: {
      monthlyCommitmentHalalas: 0,
      monthlyCommitmentSar: formatSarFromHalalas(0),
      expiringWithin7Days: 0,
      walletBalanceHalalas: 0,
      alertCount: 0,
    },
    items: [],
    checks: [],
    cache: { source: "database", ageMs: 0 },
    readBudgetMs: snapshotBudgetMs(),
    refreshCutoffMs: REFRESH_CUTOFF_MS,
  };
}

async function assemble(db: VaultDb, rows: SubscriptionItemRow[], now: Date, source: VaultPayload["cache"]["source"], ageMs: number): Promise<VaultPayload> {
  const receipts = await listVaultReceipts(db);
  const latest = new Map<string, (typeof receipts)[number]>();
  for (const receipt of receipts) {
    if (receipt.itemId && !latest.has(receipt.itemId)) latest.set(receipt.itemId, receipt);
  }
  const items = rows.map(row => {
    const receipt = row.id ? latest.get(row.id) : undefined;
    return toItemView(row, receipt ? {
      id: receipt.id,
      traceId: receipt.traceId,
      connectorName: receipt.connectorName,
      httpStatus: receipt.httpStatus,
      latencyMs: receipt.latencyMs,
      rawHash: receipt.rawHash,
      errorFingerprint: receipt.errorFingerprint,
      checkedAt: receipt.checkedAt instanceof Date ? receipt.checkedAt.toISOString() : new Date(receipt.checkedAt).toISOString(),
      checkStatus: receipt.checkStatus,
    } : null);
  });
  const commitment = items.filter(item => item.status !== "expired");
  const monthly = commitment.reduce((sum, item) => sum + item.normalizedMonthlySarHalalas, 0);
  const horizon = now.getTime() + 7 * 24 * 60 * 60 * 1000;
  const expiring = items.filter(item => {
    if (!item.renewalAt) return false;
    const at = Date.parse(item.renewalAt);
    return at >= now.getTime() && at < horizon;
  }).length;
  const wallet = items.reduce((sum, item) => sum + item.walletBalanceMinor, 0);
  const alerts = items.filter(item => item.status === "payment_declined" || item.sslStatus === "mismatch" || item.sslStatus === "HOSTNAME_MISMATCH").length;
  return {
    generatedAt: now.toISOString(),
    counters: {
      monthlyCommitmentHalalas: monthly,
      monthlyCommitmentSar: formatSarFromHalalas(monthly),
      expiringWithin7Days: expiring,
      walletBalanceHalalas: wallet,
      alertCount: alerts,
    },
    items,
    checks: [],
    cache: { source, ageMs },
    readBudgetMs: snapshotBudgetMs(),
    refreshCutoffMs: REFRESH_CUTOFF_MS,
  };
}

function timeoutCheck(cutoffMs: number, latencyMs: number): VaultCheckView {
  const reason = `connector_exceeded_${cutoffMs}ms`;
  return {
    connectorName: "vault-refresh",
    status: "TIMEOUT_FALLBACK",
    latencyMs,
    cutoffMs,
    errorFingerprint: fingerprint(reason),
    reason,
    httpStatus: null,
    connected: false,
    itemId: null,
  };
}

export async function getVaultSnapshot(db: VaultDb, options: {
  cache?: VaultLruCache;
  now?: Date;
  loadItems?: (signal: AbortSignal) => Promise<SubscriptionItemRow[]>;
  revalidate?: boolean;
} = {}): Promise<VaultPayload> {
  const cache = options.cache ?? sharedVaultCache();
  const now = options.now ?? new Date();
  const hit = cache.get<VaultPayload>(CACHE_KEY, now.getTime());
  if (hit?.state === "fresh") {
    return { ...hit.value, cache: { source: "memory", ageMs: hit.ageMs }, readBudgetMs: snapshotBudgetMs() };
  }
  if (hit?.state === "stale") {
    if (options.revalidate !== false) {
      void refreshVault(db, { ...options, revalidate: false }).catch(() => undefined);
    }
    return { ...hit.value, cache: { source: "stale", ageMs: hit.ageMs }, readBudgetMs: snapshotBudgetMs() };
  }

  const controller = new AbortController();
  const started = Date.now();
  const loadItems = options.loadItems ?? ((signal: AbortSignal) => {
    if (signal.aborted) return Promise.reject(new CutoffError(snapshotBudgetMs()));
    return listVaultItems(db);
  });
  try {
    const payload = await raceCutoff((async () => {
      const rows = await loadItems(controller.signal);
      return assemble(db, rows, now, "database", Date.now() - started);
    })(), snapshotBudgetMs(), () => controller.abort());
    cache.set(CACHE_KEY, payload, now.getTime());
    return payload;
  } catch (error) {
    if (!(error instanceof CutoffError)) throw error;
    const last = cache.get<VaultPayload>(CACHE_KEY, now.getTime());
    const base = last?.value ?? emptyPayload(now);
    return {
      ...base,
      generatedAt: now.toISOString(),
      checks: [...base.checks, timeoutCheck(error.cutoffMs, Date.now() - started)],
      cache: { source: last ? "stale" : "database", ageMs: last?.ageMs ?? error.cutoffMs },
      readBudgetMs: snapshotBudgetMs(),
    };
  }
}

async function persistCheck(db: VaultDb, check: ExternalCheck extends never ? never : Awaited<ReturnType<ExternalCheck["run"]>> & { name: string }) {
  const existing = await findReceiptByHash(db, check.rawHash);
  if (!existing) {
    try {
      await insertSyncReceipt(db, {
        itemId: check.itemId ?? null,
        traceId: randomUUID(),
        connectorName: check.name,
        httpStatus: check.httpStatus,
        latencyMs: check.latencyMs,
        rawHash: check.rawHash,
        errorFingerprint: check.errorFingerprint,
        checkStatus: check.status,
      });
    } catch (error) {
      const duplicate = await findReceiptByHash(db, check.rawHash);
      if (!duplicate) throw error;
    }
  }
  if (check.itemId && check.sslStatus) {
    await updateItemProbe(db, check.itemId, { sslStatus: check.sslStatus, lastSyncedAt: new Date() });
  }
}

export function productionChecks(items: VaultPayload["items"]): ExternalCheck[] {
  const domainChecks: ExternalCheck[] = items.filter(item => isDomain(item.targetDomainOrAccount)).map(item => ({
    name: "domain-tls",
    run: async signal => {
      if (signal.aborted) throw new DOMException("aborted", "AbortError");
      const inspection = await inspectDomain(item.targetDomainOrAccount as string);
      const sslStatus = inspection.status === "HOSTNAME_MISMATCH" ? "mismatch" : inspection.status === "OK" ? "ok" : inspection.status.toLowerCase();
      return {
        status: inspection.status === "OK"
          ? "OK"
          : inspection.status === "HOSTNAME_MISMATCH"
            ? "HOSTNAME_MISMATCH"
            : inspection.status === "TIMEOUT_FALLBACK"
              ? "TIMEOUT_FALLBACK"
              : "BLOCKED",
        latencyMs: inspection.latencyMs,
        httpStatus: null,
        reason: inspection.reason,
        errorFingerprint: inspection.errorFingerprint,
        rawHash: sha256(`${item.id}:${inspection.status}:${inspection.addresses.join(",")}`),
        connected: inspection.connected,
        itemId: item.id,
        sslStatus,
      };
    },
  }));
  return [
    ...domainChecks,
    {
      name: "namecheap",
      run: async signal => {
        const result = await readNamecheap({ signal });
        return { ...result, status: result.status, itemId: null };
      },
    },
    {
      name: "ai-usage",
      run: async signal => {
        const result = await readAiUsage({ signal });
        return {
          status: result.status,
          latencyMs: result.latencyMs,
          httpStatus: null,
          reason: result.reason,
          errorFingerprint: result.errorFingerprint,
          rawHash: result.rawHash,
          connected: result.connected,
          itemId: null,
        };
      },
    },
  ];
}

export async function refreshVault(db: VaultDb, options: {
  cache?: VaultLruCache;
  now?: Date;
  checks?: ExternalCheck[];
  timeoutMs?: number;
  loadItems?: (signal: AbortSignal) => Promise<SubscriptionItemRow[]>;
  revalidate?: boolean;
} = {}): Promise<VaultPayload> {
  const cache = options.cache ?? sharedVaultCache();
  const now = options.now ?? new Date();
  const current = await getVaultSnapshot(db, {
    cache,
    now,
    loadItems: options.loadItems,
    revalidate: false,
  });
  const checks = options.checks ?? productionChecks(current.items);
  const cutoffMs = refreshCapMs(options.timeoutMs);
  const controller = new AbortController();
  const started = Date.now();
  try {
    const results = await raceCutoff(
      Promise.all(checks.map(async check => ({ name: check.name, ...(await check.run(controller.signal)) }))),
      cutoffMs,
      () => controller.abort(),
    );
    for (const result of results) {
      await persistCheck(db, result);
    }
    cache.clear();
    const refreshed = await getVaultSnapshot(db, { cache, now, loadItems: options.loadItems });
    return {
      ...refreshed,
      checks: results.map(result => ({
        connectorName: result.name,
        status: result.status,
        latencyMs: result.latencyMs,
        cutoffMs,
        errorFingerprint: result.errorFingerprint,
        reason: result.reason,
        httpStatus: result.httpStatus,
        connected: result.connected,
        itemId: result.itemId ?? null,
      })),
    };
  } catch (error) {
    controller.abort();
    if (!(error instanceof CutoffError)) throw error;
    const reason = `connector_exceeded_${error.cutoffMs}ms`;
    await insertSyncReceipt(db, {
      itemId: null,
      traceId: randomUUID(),
      connectorName: "vault-refresh",
      httpStatus: null,
      latencyMs: Date.now() - started,
      rawHash: sha256(`${reason}:${current.generatedAt}:${randomUUID()}`),
      errorFingerprint: fingerprint(reason),
      checkStatus: "TIMEOUT_FALLBACK",
    });
    return {
      ...current,
      checks: [timeoutCheck(error.cutoffMs, Date.now() - started)],
      cache: { source: current.cache.source === "database" ? "database" : current.cache.source, ageMs: current.cache.ageMs },
      refreshCutoffMs: error.cutoffMs,
    };
  }
}

export async function ingestSignedReceipt(db: VaultDb, rawBody: string, header: string | undefined, secret: string | undefined, cache = sharedVaultCache()) {
  const inspected = inspectReceiptWebhook(rawBody, header, secret);
  if (inspected.status !== "OK" || !inspected.extract) return inspected;
  const existing = await findReceiptByHash(db, inspected.rawHash);
  if (existing) {
    return { ...inspected, status: "DUPLICATE" as const, connected: false, reason: "raw_hash", errorFingerprint: fingerprint("raw_hash") };
  }
  const item = await upsertReceiptItem(db, inspected.extract);
  await insertSyncReceipt(db, {
    itemId: item.id,
    traceId: randomUUID(),
    connectorName: "n8n-receipt",
    httpStatus: 200,
    latencyMs: 0,
    rawHash: inspected.rawHash,
    errorFingerprint: null,
    checkStatus: "OK",
  });
  cache.clear();
  return { ...inspected, itemId: item.id };
}
