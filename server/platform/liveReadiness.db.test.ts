import { describe, expect, it } from "vitest";
import { runLiveReadinessCheck } from "./liveReadiness";

const databaseUrl = process.env.DATABASE_URL;
const describeDb = databaseUrl ? describe : describe.skip;

describeDb("live readiness read-only database check", () => {
  it("reads schema and ingestion aggregates without admitting data", async () => {
    const receipt = await runLiveReadinessCheck(databaseUrl);
    expect(receipt.mode).toBe("READ_ONLY");
    expect(receipt.DB_CONNECTION).toBe("PASS");
    expect(receipt.POSTGRES_RUNNING).toBe("PASS");
    expect(receipt.DB_TABLES).toBeGreaterThan(0);
    expect(receipt.INGESTION_TABLES_PRESENT).toBe("YES");
    expect(receipt.TENANT_ISOLATION_CHECK).toBe("PASS");
    expect(receipt.LIVE_SYNC).toBe("NO_DATA_YET");
  });
});
