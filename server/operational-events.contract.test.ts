import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("operational event connector layer contract", () => {
  const migration = read("drizzle/0044_operational_event_connector_layer.sql");
  const router = read("server/routers/operationalEvents.ts");
  const ui = read("client/src/pages/OwnerOperationalEventsPage.tsx");
  const app = read("client/src/App.tsx");
  const rbac = read("server/auth/rbac.ts");

  it("uses tenant-scoped composite foreign keys and idempotency constraints", () => {
    expect(migration).toContain("operational_source_profiles_tenant_profile_uq UNIQUE (tenant_id, profile_id)");
    expect(migration).toContain("FOREIGN KEY (tenant_id, profile_id)");
    expect(migration).toContain("operational_observed_events_idempotency_uq UNIQUE (tenant_id, profile_id, external_event_id)");
    expect(migration).toContain("operational_observed_events_evidence_uq UNIQUE (tenant_id, profile_id, evidence_hash)");
    expect(migration).toContain("FOREIGN KEY (tenant_id, event_id)");
    expect(migration).toContain("operational_observed_events_tenant_event_uq ON operational_observed_events(tenant_id, event_id)");
  });

  it("rejects media, plate, biometric and credential values rather than storing surveillance content", () => {
    for (const term of ["image", "video", "audio", "base64", "plate", "face", "biometric", "password", "secret", "api.?key", "token"]) expect(router).toContain(term);
    expect(router).toContain("SENSITIVE_EVENT_FIELD_FORBIDDEN");
    expect(router).toContain("SENSITIVE_MEDIA_OR_IDENTIFIER_FORBIDDEN");
    expect(migration).toContain("operational_observed_events_payload_no_media_ck");
  });

  it("requires a read-only source profile and preserves no-write-back semantics", () => {
    expect(router).toContain("SOURCE_MIRROR_NOT_READ_ONLY");
    expect(router).toContain("readOnly: true as const");
    expect(router).toContain("writeBackEnabled: false as const");
    expect(router).not.toContain("fetch(");
    expect(router).not.toContain("axios");
  });

  it("cannot generate financial documents or payments from an observation", () => {
    expect(router).toContain("automaticInvoiceCreation: false as const");
    expect(router).toContain("automaticPayment: false as const");
    expect(router).toContain("REVIEW_REQUIRED");
    expect(router).not.toContain("INSERT INTO invoices");
    expect(router).not.toContain("INSERT INTO journal_entries");
    expect(router).not.toContain("INSERT INTO payments");
  });

  it("wires a guarded owner interface and says honestly that a source is not a live connector", () => {
    expect(app).toContain('path="owner/operational-events"');
    expect(rbac).toContain('"/owner/operational-events": "settings"');
    expect(ui).toContain("لا تطلب كلمة مرور");
    expect(ui).toContain("لا صورة ولا فيديو ولا لوحة");
    expect(ui).toContain("ولا تنشئ فاتورة أو سداداً تلقائياً");
  });
});
