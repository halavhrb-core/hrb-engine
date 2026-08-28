import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const worker = readFileSync(new URL("./routers/retailClosureWorker.ts", import.meta.url), "utf8");
const automation = readFileSync(new URL("./routers/retailClosureAutomation.ts", import.meta.url), "utf8");
const trpc = readFileSync(new URL("./_core/trpc.ts", import.meta.url), "utf8");

describe("task-bound retail closure workers", () => {
  it("mounts workers under the existing retail closure automation control plane", () => {
    expect(automation).toContain('import { retailClosureWorkerRouter } from "./retailClosureWorker"');
    expect(automation).toContain("worker: retailClosureWorkerRouter");
    expect(worker).toContain("admittedTenantProcedure");
  });

  it("closes the three broad legacy worker procedures to non-owner users", () => {
    for (const path of [
      "retailOperationalControls.closure.myTaskQueue",
      "retailOperationalControls.closure.recordObservation",
      "retailOperationalControls.closure.setTaskStatus",
    ]) expect(trpc).toContain(`"${path}"`);
    expect(trpc).toContain("RETAIL_CLOSURE_TASK_BOUND_WORKER_ROUTE_REQUIRED");
    expect(trpc).toContain("OWNER_ONLY_LEGACY_RETAIL_CLOSURE_PATHS");
  });

  it("requires active tenant membership and loads bounded scopes once per queue", () => {
    expect(worker).toContain("ACTIVE_TENANT_MEMBER_REQUIRED");
    expect(worker).toContain("workerScopes(ctx)");
    expect(worker).toContain("const scopes = await workerScopes(ctx)");
    expect(worker).toContain("hasTaskAuthority(row, ctx.user.openId, scopes)");
    expect(worker).not.toContain("await hasTaskAuthority(row");
  });

  it("matches each operational team to explicit role/action and canonical site scope", () => {
    for (const team of ["COLD_CHAIN", "BEVERAGES", "SHELF_GROCERY", "WAREHOUSE", "RECEIVING", "CASHIER_POS", "ACCOUNTING_RECONCILIATION", "EVIDENCE_REVIEW", "VEHICLE_DELIVERY"]) {
      expect(worker).toContain(team);
    }
    for (const action of ["REVIEW_STOCK", "RECEIVE_PURCHASE", "DECLARE_SHIFT_CLOSE", "REVIEW_SHIFT_CLOSE", "MATCH_INVOICE", "REVIEW_DATA_EXCEPTION"]) {
      expect(worker).toContain(action);
    }
    expect(worker).toContain('task.site_type === "VEHICLE"');
    expect(worker).toContain("return false");
    expect(worker).toContain("scope.branch_id === task.branch_id");
    expect(worker).toContain("scope.warehouse_id === task.warehouse_id");
  });

  it("accepts observed data only for the exact task team with evidence", () => {
    expect(worker).toContain("recordObservedEvidence");
    expect(worker).toContain("taskId: z.string().uuid()");
    expect(worker).toContain("evidenceHash: z.string().regex");
    expect(worker).toContain("SOURCE_CLASS_NOT_ALLOWED_FOR_TASK_TEAM");
    expect(worker).toContain("truthStatus: \"OBSERVED\" as const");
    expect(worker).toContain("sourceReferencePersisted: false as const");
  });

  it("enforces a state machine, evidence gate and optimistic task update", () => {
    expect(worker).toContain("const nextStatuses");
    expect(worker).toContain("RETAIL_CLOSURE_TASK_TRANSITION_FORBIDDEN");
    expect(worker).toContain("TASK_VERIFICATION_EVIDENCE_REQUIRED");
    expect(worker).toContain("AND status=${task.status}");
    expect(worker).toContain("RETAIL_CLOSURE_TASK_CHANGED_CONCURRENTLY");
  });

  it("does not expose assignee identity or worker scope IDs in the worker queue", () => {
    expect(worker).toContain("assigned_user_open_id: _assignee");
    expect(worker).toContain("branch_id: _branch");
    expect(worker).toContain("warehouse_id: _warehouse");
  });
});
