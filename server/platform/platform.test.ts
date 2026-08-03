import { describe, expect, it } from "vitest";
import { EventOutbox, PlatformError, type Actor } from "./governance";
import { BusinessService, type Contract } from "./business";
import { requestLeave, viewPayslip, SAUDI_ADAPTERS } from "./workforce";
import { certifyClaim, progress } from "./operations";
import { ApiKeyService, authorizeAiAction, ReplayGuard } from "./integrations";
import { createHmac } from "node:crypto";
import { readiness } from "./readiness";

const actor = (
  tenantId: string,
  userId = "u1",
  ...permissions: string[]
): Actor => ({ tenantId, userId, permissions: new Set(permissions) });
describe("shared business governance", () => {
  it("isolates tenants and enforces customer credit exposure", () => {
    const service = new BusinessService(new EventOutbox()),
      customer = { tenantId: "a", creditLimit: 100, exposure: 80 };
    expect(() =>
      service.changeCreditLimit(
        actor("b", "u", "customers.credit.manage"),
        customer,
        90
      )
    ).toThrow("TENANT_MISMATCH");
    expect(() =>
      service.changeCreditLimit(
        actor("a", "u", "customers.credit.manage"),
        customer,
        70
      )
    ).toThrow("CREDIT_LIMIT_BELOW_EXPOSURE");
  });
  it("separates contract author and approver and preserves approved versions", () => {
    const outbox = new EventOutbox(),
      service = new BusinessService(outbox);
    const contract: Contract = {
      id: "c",
      tenantId: "a",
      status: "DRAFT",
      version: 1,
      versions: [{ number: 1, terms: "original" }],
    };
    service.submitContract(
      actor("a", "maker", "contracts.create"),
      contract,
      1
    );
    expect(() =>
      service.approveContract(
        actor("a", "maker", "contracts.create"),
        contract,
        2
      )
    ).toThrow("FORBIDDEN");
    service.approveContract(
      actor("a", "checker", "contracts.approve"),
      contract,
      2
    );
    service.amend(actor("a", "maker", "contracts.create"), contract, "new");
    expect(contract.versions[0].terms).toBe("original");
    expect(outbox.events[0].type).toBe("CONTRACT_APPROVED");
  });
});
describe("workforce", () => {
  it("prevents overlapping leave and cross-employee payslip access", () => {
    const leave = {
      tenantId: "a",
      employeeId: "e",
      start: new Date("2026-08-02"),
      end: new Date("2026-08-04"),
      days: 3,
    };
    expect(() =>
      requestLeave(actor("a", "e", "leave.request"), [leave], leave, 10)
    ).toThrow("LEAVE_OVERLAP");
    expect(() =>
      viewPayslip(
        actor("a", "other", "payslip.self.read"),
        { tenantId: "a", employeeUserId: "e" },
        new EventOutbox()
      )
    ).toThrow("FORBIDDEN");
    expect(
      Object.values(SAUDI_ADAPTERS).every(x => x === "NOT_CONFIGURED")
    ).toBe(true);
  });
});
describe("projects", () => {
  it("calculates weighted progress, BOQ limit and retention", () => {
    expect(
      progress([
        { weight: 1, completion: 50 },
        { weight: 3, completion: 100 },
      ])
    ).toBe(87.5);
    const claim = {
      tenantId: "a",
      quantity: 11,
      boqQuantity: 10,
      approvedVariation: 0,
      gross: 1000,
      retentionRate: 0.1,
    };
    expect(() =>
      certifyClaim(
        actor("a", "p", "projects.claims.approve"),
        claim,
        new EventOutbox()
      )
    ).toThrow("BOQ_EXCEEDED");
    expect(
      certifyClaim(
        actor("a", "p", "projects.claims.approve"),
        { ...claim, approvedVariation: 1 },
        new EventOutbox()
      )
    ).toEqual({ retention: 100, net: 900 });
  });
});
describe("integration security and readiness", () => {
  it("hashes API keys, confines tenant, and rejects webhook replay", () => {
    const service = new ApiKeyService(),
      owner = actor("a", "u", "integrations.keys.manage");
    const created = service.create(owner, ["read"]);
    expect(service.verify(created.key, "a")).toBe(true);
    expect(service.verify(created.key, "b")).toBe(false);
    const guard = new ReplayGuard(),
      body = "{}",
      secret = "test-only",
      sig = createHmac("sha256", secret).update(body).digest("hex");
    guard.verify(body, sig, secret, "d1");
    expect(() => guard.verify(body, sig, secret, "d1")).toThrow(
      "WEBHOOK_REPLAY"
    );
  });
  it("requires AI approval and never overstates readiness", () => {
    expect(() =>
      authorizeAiAction(actor("a", "u", "ai.use"), "POST_LEDGER", true)
    ).toThrow("AI_ACTION_PROHIBITED");
    expect(
      readiness({
        TENANT_ISOLATION: { status: "VERIFIED", checkedAt: new Date() },
      }).overallReady
    ).toBe(false);
  });
});
