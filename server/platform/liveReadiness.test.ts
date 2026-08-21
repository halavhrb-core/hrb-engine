import { describe, expect, it } from "vitest";
import {
  buildBlockedReceipt,
  evaluateReadOnlySnapshot,
  formatLiveReadinessReceipt,
} from "./liveReadiness";

describe("live readiness receipt", () => {
  it("fails closed when no production database configuration exists", () => {
    const receipt = buildBlockedReceipt("DATABASE_URL_NOT_READY");
    expect(receipt.DB_CONNECTION).toBe("BLOCKED");
    expect(receipt.LIVE_SYNC).toBe("BLOCKED");
    expect(formatLiveReadinessReceipt(receipt)).not.toMatch(/:\/\/|password\s*=|secret\s*=/i);
  });

  it("reports no data yet rather than a false verified sync", () => {
    const receipt = evaluateReadOnlySnapshot({
      table_count: "113",
      intake_batches_count: "0",
      staging_rows_count: "0",
      reconciliation_count: "0",
      missing_tenant_count: "0",
    }, true);
    expect(receipt.DB_CONNECTION).toBe("PASS");
    expect(receipt.INGESTION_TABLES_PRESENT).toBe("YES");
    expect(receipt.TENANT_ISOLATION_CHECK).toBe("PASS");
    expect(receipt.LIVE_SYNC).toBe("NO_DATA_YET");
  });

  it("blocks verified status when a tenant-scoped intake table has unscoped rows", () => {
    const receipt = evaluateReadOnlySnapshot({
      table_count: "113",
      intake_batches_count: "1",
      staging_rows_count: "1",
      reconciliation_count: "1",
      missing_tenant_count: "1",
    }, true);
    expect(receipt.TENANT_ISOLATION_CHECK).toBe("FAIL");
    expect(receipt.LIVE_SYNC).toBe("BLOCKED");
  });

  it("requires evidence from every ingestion stage before verified sync", () => {
    const receipt = evaluateReadOnlySnapshot({
      table_count: "113",
      intake_batches_count: "1",
      staging_rows_count: "3",
      reconciliation_count: "1",
      missing_tenant_count: "0",
    }, true);
    expect(receipt.LIVE_SYNC).toBe("VERIFIED");
  });
});
