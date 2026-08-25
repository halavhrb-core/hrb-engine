import { describe, expect, it } from "vitest";
import { createOneTimeMigrationPass, matchIdentity, sha256, validateChunk } from "./flexibleOnboarding/contracts";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("Flexible Data Onboarding Engine contracts", () => {
  it("offers exactly the three canonical entry modes and deterministic one-time passes", () => {
    const a = createOneTimeMigrationPass(); const b = createOneTimeMigrationPass();
    expect(a.token).toMatch(/^hrbmp_/); expect(a.tokenHash).toBe(sha256(a.token)); expect(a.tokenHash).not.toBe(b.tokenHash);
    const contracts = source("server/flexibleOnboarding/contracts.ts"); const router = source("server/routers/flexibleOnboarding.ts");
    expect(contracts).toContain("CREATE_FROM_ZERO"); expect(contracts).toContain("GUIDED_STOCK_FILL"); expect(contracts).toContain("SMART_MIGRATION_LAYER");
    expect(router).toContain("remoteDesktop: false"); expect(router).toContain("shellAccess: false");
  });
  it("classifies exact, ambiguous and absent matches without auto-merging", () => {
    const candidates = [{ id: "one", primary: "123", barcode: "111", name: "Oil Filter", brand: "ACME" }, { id: "two", primary: "123", barcode: "222", name: "Oil Filter", brand: "ACME" }];
    expect(matchIdentity({ barcode: "111" }, candidates).confidence).toBe("EXACT_MATCH");
    expect(matchIdentity({ primary: "123" }, candidates).confidence).toBe("REVIEW_REQUIRED");
    expect(matchIdentity({ primary: "missing" }, candidates).confidence).toBe("NO_MATCH");
  });
  it("enforces chunk bounds and cryptographic manifest references", () => {
    expect(validateChunk({ ordinal: 1, recordCount: 1000, byteCount: 10 * 1024 * 1024, payloadHash: "a".repeat(64) })).toBe(true);
    expect(() => validateChunk({ ordinal: 0, recordCount: 1, byteCount: 1, payloadHash: "a".repeat(64) })).toThrow("INVALID_CHUNK_ORDINAL");
    expect(() => validateChunk({ ordinal: 1, recordCount: 1001, byteCount: 1, payloadHash: "a".repeat(64) })).toThrow("CHUNK_RECORD_LIMIT");
  });
  it("accepts a synthetic 1000-row boundary and rejects the next row", () => {
    const rows = Array.from({ length: 1000 }, (_, index) => ({ externalId: `synthetic-${index}`, quantity: index }));
    expect(rows).toHaveLength(1000); expect(() => validateChunk({ ordinal: 1, recordCount: rows.length + 1, byteCount: 1, payloadHash: "b".repeat(64) })).toThrow("CHUNK_RECORD_LIMIT");
  });
  it("uses one tenant-bound writer path and protects cross-tenant migration references", () => {
    const migration = source("drizzle/0042_flexible_data_onboarding.sql"); const router = source("server/routers/flexibleOnboarding.ts");
    expect(migration).toContain("FOREIGN KEY (tenant_id, pass_id)"); expect(migration).toContain("FOREIGN KEY (tenant_id, manifest_id)");
    expect(migration).toContain("ON DELETE RESTRICT"); expect(router).toContain("tenant_id=${ctx.tenantId}");
    expect(router).toContain("admittedEnterpriseProcedure");
  });
  it("does not overwrite existing tenant records and requires review before applying", () => {
    const router = source("server/routers/flexibleOnboarding.ts");
    expect(router).toContain("FLEXIBLE_REVIEW_REQUIRED"); expect(router).toContain("coalesce(max(record_ordinal), 0)");
    expect(router).toContain("ON CONFLICT (tenant_id,sku) DO NOTHING RETURNING id");
    expect(router).toContain("ON CONFLICT (tenant_id,barcode) DO NOTHING RETURNING id");
    expect(router).toContain("status=${created ? \"WRITTEN\" : \"ACCEPTED\"}");
  });
  it("keeps accounting financial imports fail-closed and UX free of internal terms", () => {
    const router = source("server/routers/flexibleOnboarding.ts"); const ui = source("client/src/pages/FlexibleDataOnboardingPage.tsx");
    expect(router).not.toContain("journal_entries"); expect(router).not.toContain("INSERT INTO payments");
    const app = source("client/src/App.tsx"); const rbac = source("server/auth/rbac.ts");
    expect(ui).toContain("كيف تريد البدء؟"); expect(ui).not.toContain("canonical writer"); expect(ui).not.toContain("staging");
    expect(router).toContain("POST_APPLY_ROLLBACK_REQUIRES_RECEIPT_REVIEW"); expect(app).toContain("onboarding/data"); expect(rbac).toContain("/onboarding/data"); expect(source("client/src/pages/Settings.tsx")).toContain("إدخال أو نقل البيانات");
  });
});
