import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import { sourceAgentRouter } from "./routers/sourceAgent";

const { getDb, execute } = vi.hoisted(() => ({ getDb: vi.fn(), execute: vi.fn() }));
vi.mock("./db", () => ({ getDb }));
let dir: string;
let file: string;

const key = generateKeyPairSync("ed25519");
const now = Date.parse("2026-12-18T03:30:00Z");
const quote = {
  gtin: "4006381333931",
  currency: "SAR",
  unit: "piece",
  unitPrice: "10.20",
  observedAt: "2026-12-18T03:00:00Z",
  sourceSha256: "a".repeat(64),
};
const row = {
  receipt_id: "6ef889a6-8dcf-4ba5-979a-029549a0fbc2",
  line_id: "1",
  barcode: quote.gtin,
  unit: quote.unit,
  currency: quote.currency,
  actual: "10.30",
  received_ms: now - 1000,
  invoice_count: 2,
};

function caller() {
  return sourceAgentRouter.createCaller({
    user: { id: 100, role: "admin", status: "active", openId: "server-identity", tenantId: "tenant-a" },
    req: { headers: {} }, res: {},
  } as unknown as TrpcContext);
}

function serveSnapshot(quotes: (typeof quote)[], tamper = false) {
  const data = Buffer.from(JSON.stringify({ schema: "HRB_WHOLESALE_V1", producer: "market-research", quotes }));
  const signature = sign(null, data, key.privateKey).toString("base64");
  writeFileSync(file, tamper ? Buffer.concat([data, Buffer.from(" ")]) : data);
  writeFileSync(file + ".sig", signature);
}

describe("tenant-only invoice comparisons", () => {
  beforeEach(() => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "100");
    vi.stubEnv("HRB_RUNTIME_ZONE", "sovereign");
    vi.stubEnv("GOOGLE_CLOUD_REGION", "me-central2");
    dir = mkdtempSync(join(realpathSync(process.cwd()), ".tenant-quote-test-"));
    file = join(dir, "quotes.json");
    vi.stubEnv("HRB_VERIFIED_QUOTES_FILE", file);
    vi.stubEnv("HRB_QUOTES_PUBLIC_KEY_PEM", key.publicKey.export({ format: "pem", type: "spki" }).toString());
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("unexpected network"); }));
    vi.spyOn(Date, "now").mockReturnValue(now);
    getDb.mockResolvedValue({ execute });
    execute.mockResolvedValue({ rows: [row] });
    serveSnapshot([quote]);
  });

  afterEach(() => {
    rmSync(dir, { force: true, recursive: true });
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it.each(["tenant-context", "inventory"])("automatically checks %s without inventing customer lines", async agentId => {
    execute.mockResolvedValueOnce({ rows: [] });
    const result = await caller().ask({ agentId, question: "قارن فواتير الشراء" });
    expect(result).toMatchObject({
      tenant_scope: "SERVER_VERIFIED_MEMBERSHIP",
      price_audit: {
        snapshot: "VERIFIED",
        customer_invoices: { count: 2, status: "MISSING_PRODUCT_LINES" },
        supplier_invoice_lines: {
          reviewed: 1, unmatched: 0, comparisons: [{ line_id: "1", unit_delta: "0.10", direction: "ABOVE" }],
        },
      },
    });
    const text = JSON.stringify(result);
    expect(text).not.toContain("server-identity");
    expect(text).not.toContain(quote.gtin);
  });

  it("rejects client quotes, missing membership, or an unpinned region before reading a file", async () => {
    await expect(caller().tenantPriceAudit({ quote } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    execute.mockResolvedValueOnce({ rows: [] });
    await expect(caller().tenantPriceAudit()).rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.stubEnv("GOOGLE_CLOUD_REGION", "me-central1");
    await expect(caller().tenantPriceAudit()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDb).toHaveBeenCalledTimes(1);
  });

  it("rejects redirection through a symlink even when the target is signed", async () => {
    symlinkSync(file, file + ".alias");
    symlinkSync(file + ".sig", file + ".alias.sig");
    vi.stubEnv("HRB_VERIFIED_QUOTES_FILE", file + ".alias");
    expect((await caller().tenantPriceAudit()).snapshot).toBe("INVALID");
  });

  it("reports tampered, missing and non-public snapshots without comparing", async () => {
    serveSnapshot([quote], true);
    expect(await caller().tenantPriceAudit()).toMatchObject({ snapshot: "INVALID", supplier_invoice_lines: { comparisons: [] } });
    const overbroad = { ...quote, tenant_id: "disallowed" };
    serveSnapshot([overbroad]);
    expect(await caller().tenantPriceAudit()).toMatchObject({ snapshot: "INVALID" });
    vi.stubEnv("HRB_VERIFIED_QUOTES_FILE", "");
    expect(await caller().tenantPriceAudit()).toMatchObject({ snapshot: "NOT_CONFIGURED", supplier_invoice_lines: { comparisons: [] } });
  });

  it("requires identical GTIN, currency and unit, a valid barcode and a recent nonfuture receipt", async () => {
    const rows = [
      { ...row, barcode: "5901234123457" }, { ...row, currency: "USD" },
      { ...row, unit: "case" }, { ...row, barcode: "4006381333932" },
      { ...row, received_ms: now + 1 }, { ...row, received_ms: now - 3600000 },
    ];
    execute.mockResolvedValueOnce({ rows });
    const report = await caller().tenantPriceAudit();
    expect(report.supplier_invoice_lines).toMatchObject({ reviewed: 6, unmatched: 6, comparisons: [] });
  });

  it("refuses stale or conflicting prices even when signed", async () => {
    serveSnapshot([{ ...quote, observedAt: "2026-12-17T03:29:59Z" }]);
    expect((await caller().tenantPriceAudit()).supplier_invoice_lines.comparisons).toEqual([]);
    serveSnapshot([quote, { ...quote, unitPrice: "10.21" }]);
    expect((await caller().tenantPriceAudit()).supplier_invoice_lines.comparisons).toEqual([]);
  });

  it("uses the most recent unambiguous price and preserves exact negative differences", async () => {
    serveSnapshot([quote, { ...quote, unitPrice: "11.39", observedAt: "2026-12-18T03:15:00Z" }]);
    expect((await caller().tenantPriceAudit()).supplier_invoice_lines.comparisons)
      .toMatchObject([{ unit_delta: "-1.09", direction: "BELOW" }]);
  });
});
