import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("Smart Edge real-data go-live guards", () => {
  it("keeps Ingestion Core behind Legal Data Admission and closes the legacy accounting bridge", () => {
    const trpc = read("server/_core/trpc.ts");
    expect(trpc).toContain("const PROTECTED_REAL_DATA_ADMISSION_PREFIXES = [");
    expect(trpc).toContain('"ingestion."');
    expect(trpc).toContain('"ingestionCore."');
    expect(trpc).toContain("await assertLegalDataAdmission(tenantId)");
    expect(trpc).toContain('"logisticsAccounting."');
  });

  it("requires legal admission before Edge approval or batch persistence and exposes lifecycle controls", () => {
    const routes = read("server/smartEdge/routes.ts");
    expect(routes).toContain(
      'app.post("/api/smart-edge/registrations/:edgeId/revoke"',
    );
    expect(routes).toContain(
      'app.post("/api/smart-edge/registrations/:edgeId/rotate-key"',
    );
    expect(routes).toContain("connection_state = 'REVOKED'");
    expect(routes).toContain("EDGE_CREDENTIAL_ROTATED");

    const approve = routes.indexOf(
      'app.post("/api/smart-edge/registrations/:edgeId/approve"',
    );
    const approveGate = routes.indexOf(
      "requireLegalAdmission(owner.tenantId, res)",
      approve,
    );
    const approveWrite = routes.indexOf(
      "connection_state = 'APPROVED'",
      approve,
    );
    expect(approve).toBeGreaterThanOrEqual(0);
    expect(approveGate).toBeGreaterThan(approve);
    expect(approveWrite).toBeGreaterThan(approveGate);

    const batch = routes.indexOf('app.post("/api/smart-edge/batches"');
    const edgeAuth = routes.indexOf(
      "hasValidDeviceSignature(req, edge)",
      batch,
    );
    const admission = routes.indexOf(
      "requireLegalAdmission(edge.tenant_id, res)",
      batch,
    );
    const stagingWrite = routes.indexOf("INSERT INTO intake_batches", batch);
    expect(batch).toBeGreaterThanOrEqual(0);
    expect(edgeAuth).toBeGreaterThan(batch);
    expect(admission).toBeGreaterThan(edgeAuth);
    expect(stagingWrite).toBeGreaterThan(admission);
  });

  it("uses a lossless PostgreSQL cursor instead of timestamp-only or first-page replay", () => {
    const agent = read("server/smartEdge/agent.ts");
    expect(agent).toContain(
      "type PostgresCursor = { v: 2; updatedAt: string | null; id: string }",
    );
    expect(agent).toContain("POSTGRES_CURSOR_V2_RESET_REQUIRED");
    expect(agent).toContain("OR (${cursorColumn} = $1 AND ${idColumn} > $2)");
    expect(agent).toContain("WHERE ${idColumn} > $1");
    expect(agent).toContain("encodePostgresCursor(rawOccurredAt, rawId)");
  });

  it("makes migration 0034 and Smart Edge runtime evidence mandatory in canonical deploy", () => {
    const deploy = read("scripts/deploy-canonical-safe.sh");
    expect(deploy).toContain("drizzle/0034_smart_edge_acquisition.sql");
    expect(deploy).toContain(
      "smart_edge_connections','smart_edge_batches','smart_edge_quarantine','smart_edge_audit_log",
    );
    expect(deploy).toContain("FAIL=SMART_EDGE_CONSTRAINTS");
    expect(deploy).toContain("dist/smart-edge/hrb-smart-edge.mjs");
    expect(deploy).toContain("SMART_EDGE_ROUTE_HTTP");
    expect(deploy).toContain("SMART_EDGE_SCHEMA=PASS");
  });
});
