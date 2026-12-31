import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";
import { platformMonitorRouter } from "./platformMonitor";
import { platformObserverRouter } from "./platformObserver";

function caller(overrides: Record<string,unknown> = {}) {
  const ctx = { user: {id: 31, role: "admin", status: "active", tenantId: "platform", ...overrides} } as TrpcContext;
  return {
    monitor: platformMonitorRouter.createCaller(ctx),
    observer: platformObserverRouter.createCaller(ctx),
  };
}
beforeEach(() => { vi.stubEnv("PLATFORM_OWNER_USER_IDS", "31"); });
afterEach(() => vi.unstubAllEnvs());
describe("owner dashboard and drill-down", () => {
  it("reads the same history on both pages without sending the full task file on the summary route", async () => {
    const {monitor,observer} = caller();
    const detail = await observer.overview();
    const summary = await monitor.status();
    expect(summary.overall_progress_percent).toEqual(detail.overall_progress_percent);
    expect(summary.ledger_updated_at).toEqual(detail.ledger_updated_at);
    expect(summary.total).toEqual(detail.tasks.length);
    expect(summary.blocked.map(t => t.task_id)).toEqual(detail.tasks.filter(t=>t.flagged&&!t.closed).map(t=>t.task_id));
    expect(summary).not.toHaveProperty("current_state");
    expect(summary).not.toHaveProperty("tasks");
  });
  it.each([{ id: 80 }, {role:"user"}, {tenantId:"demo"}, {tenantId:null}, {status:"suspended"}, {isCron:true}])(
    "keeps both ledger views restricted for %j", async changes => {
      const {monitor, observer} = caller(changes);
      await expect(monitor.status()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(monitor.ask({question:"أين السجل؟"})).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(observer.overview()).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
});
