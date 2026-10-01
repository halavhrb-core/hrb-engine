import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Express, Request, Response } from "express";
const fake = vi.hoisted(() => ({
  user: null as any,
  rows: [] as any[],
  permissions: ["dashboard", "inventory"],
  execute: vi.fn(),
}));
vi.mock("../_core/context", () => ({ createContext: async () => ({ user: fake.user }) }));
vi.mock("../db", () => ({ getDb: async () => ({
  execute: fake.execute,
  select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ permissions: fake.permissions }] }) }) }),
}) }));
vi.mock("../auth/auditRecorder", () => ({ recordAuditEvent: vi.fn() }));
import { registerAutomationTaskRoutes } from "./routes";
let handler: (req: Request, res: Response) => Promise<unknown>;
beforeEach(() => {
  fake.user = { id: 901, role: "employee", tenantId: "synthetic-tenant" };
  fake.rows = ["/inventory", "/hr", "/command", "/settings/ai-providers", "https://example.invalid", "/inventory?bad=1"].map((actionTarget, i) => ({ taskId: String(i), actionTarget }));
  fake.permissions = ["dashboard", "inventory"];
  fake.execute.mockReset().mockImplementation(async () => ({ rows: fake.rows }));
  const app = { get: (path: string, callback: typeof handler) => { if (path === "/api/tasks/automation") handler = callback; }, post: vi.fn(), patch: vi.fn() };
  registerAutomationTaskRoutes(app as unknown as Express);
});
async function invoke(query: object = {}) {
  const res = { code: 0, body: null as any, setHeader: vi.fn(), status(code: number) { this.code = code; return this; }, json(body: unknown) { this.body = body; return this; } };
  await handler({ query, headers: {} } as Request, res as unknown as Response);
  return res;
}
describe("tenant task endpoint access", () => {
  it("rejects anonymous callers before querying tasks", async () => {
    fake.user = null;
    const result = await invoke(); expect(result.code).toBe(401); expect(fake.execute).not.toHaveBeenCalled();
  });
  it("rejects missing task permission before returning business data", async () => {
    fake.permissions = ["inventory"];
    const result = await invoke(); expect(result.code).toBe(403); expect(fake.execute).not.toHaveBeenCalled();
  });
  it("filters unauthorized modules, owner control routes and external targets at the API", async () => {
    const result = await invoke(); expect(result.code).toBe(200); expect(result.body.tasks).toEqual([fake.rows[0]]);
  });
  it("keeps tenant administrators outside global owner task targets", async () => {
    fake.user.role = "admin";
    const result = await invoke(); expect(result.code).toBe(200);
    expect(result.body.tasks.map((task: any) => task.actionTarget)).toEqual(["/inventory", "/hr"]);
  });
  it("validates request filters and does not fabricate empty success on failure", async () => {
    expect((await invoke({ limit: 999 })).code).toBe(400);
    fake.execute.mockRejectedValueOnce(new Error("DATABASE_UNAVAILABLE"));
    const result = await invoke(); expect(result.code).toBe(503); expect(result.body.ok).toBe(false);
  });
});
