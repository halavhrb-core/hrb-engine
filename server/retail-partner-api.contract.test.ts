import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findDestructiveStatements, findSeedDataStatements } from "./testing/destructiveSql";

const migration = readFileSync(new URL("../drizzle/0052_retail_closure_partner_api.sql", import.meta.url), "utf8");
const partner = readFileSync(new URL("./retailPartnerApi.ts", import.meta.url), "utf8");
const server = readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8");

describe("retail closure partner API", () => {
  it("keeps migration additive and stores request digests rather than payload bodies", () => {
    expect(findDestructiveStatements(migration)).toEqual([]);
    expect(findSeedDataStatements(migration)).toEqual([]);
    expect(migration).toContain("retail_closure_partner_api_usage");
    expect(migration).toContain("request_digest char(64)");
    expect(migration).not.toMatch(/payload_body|raw_payload|request_body|secret_value|password/i);
    expect(migration).toContain("actor_api_key_id");
    expect(migration).toContain("REFERENCES api_keys(tenant_id, id)");
  });

  it("accepts only HRB partner keys and exact scoped closure operations", () => {
    expect(partner).toContain('String(row.provider) !== "hrb-partner"');
    expect(partner).toContain('retail_closure:tasks:read');
    expect(partner).toContain('retail_closure:observations:write');
    expect(partner).toContain('`retail_closure:connector_health:${providerKey}`');
    expect(partner).toContain("PARTNER_SCOPE_REQUIRED");
    expect(partner).toContain("assertLegalDataAdmission(tenantId)");
    expect(partner).toContain("PARTNER_RATE_LIMITED");
  });

  it("does not expose a partner finalization, payment, or source write-back endpoint", () => {
    expect(partner).not.toMatch(/app\.(?:post|put|patch|delete)\([^\n]*finalize/i);
    expect(partner).not.toMatch(/app\.(?:post|put|patch|delete)\([^\n]*(?:payment|write-back|writeback)/i);
    expect(partner).not.toContain("CLOSED_VERIFIED");
    expect(partner).not.toContain("APPROVED_FOR_EXTERNAL_EXECUTION");
  });

  it("parses partner JSON under a dedicated 256 KB cap before the general 50 MB parser", () => {
    expect(partner).toContain('express.json({ limit: "256kb", strict: true })');
    const partnerMount = server.indexOf("registerRetailPartnerRoutes(app);");
    const generalParser = server.indexOf('express.json({ limit: "50mb" })');
    expect(partnerMount).toBeGreaterThan(-1);
    expect(generalParser).toBeGreaterThan(-1);
    expect(partnerMount).toBeLessThan(generalParser);
  });

  it("accepts observations only through a strict evidence schema and never persists the raw source reference", () => {
    expect(partner).toContain("}).strict();");
    expect(partner).toContain("evidenceHash: z.string().regex");
    expect(partner).toContain("sourceReferenceHash = sha(input.sourceReference)");
    expect(partner).toContain("source_reference_hash");
    expect(partner).not.toContain("source_reference,");
    expect(partner).toContain("sourceReferencePersisted: false");
    expect(partner).toContain("'OBSERVED'");
  });

  it("commits partner evidence and its usage audit in one transaction", () => {
    expect(partner).toContain("db.transaction(async (tx: any)");
    expect(partner).toContain('insertUsage(tx, req, "retail_closure:observations:write"');
    expect(partner).toContain("insertUsage(tx, req, requiredScope");
    expect(partner).toContain("PARTNER_WRITE_AUDIT_TRANSACTION_FAILED");
    expect(partner).not.toMatch(/catch\s*\{[\s\S]{0,120}audit write[\s\S]{0,120}\}/i);
  });

  it("returns task geometry without tenant or assignee identity", () => {
    expect(partner).toContain("tenantIdExposed: false");
    const taskSelectStart = partner.indexOf("SELECT t.task_id,t.site_id,t.zone_id,t.team_key");
    const taskSelectEnd = partner.indexOf("LIMIT 5000", taskSelectStart);
    const taskSelect = partner.slice(taskSelectStart, taskSelectEnd);
    expect(taskSelect).not.toContain("tenant_id");
    expect(taskSelect).not.toContain("assigned_user_open_id");
  });
});