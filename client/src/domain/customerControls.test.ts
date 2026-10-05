import { describe, expect, it, vi } from "vitest";
import { workspaceDestinations, primaryDestinations, visibleTasks } from "./operationalWorkspace";
import { beginCapture } from "./captureStartup";
import { MODULE_CODES } from "../../../shared/enterprise-modules";

describe("customer operation boundaries", () => {
  it("uses explicit enabled services regardless of hidden business classification", () => {
    const enabled = ["dashboard", "manufacturing", "retail", "monitoring", "inventory"] as const;
    const classified = workspaceDestinations({ enabledModules: enabled, permissions: ["*"], role: "admin", activityTemplate: "FACTORY" });
    const unclassified = workspaceDestinations({ enabledModules: enabled, permissions: ["*"], role: "admin" });
    expect(classified.map(item => item.path)).toEqual(unclassified.map(item => item.path));
    expect(classified.some(item => item.id === "manufacturing")).toBe(true);
    expect(classified.some(item => item.id === "retail")).toBe(true);
    expect(classified.some(item => item.id === "monitoring-center")).toBe(true);
    expect(classified.some(item => item.platformOwnerOnly)).toBe(false);
  });
  it("does not expose global control links to a tenant administrator", () => {
    const items = workspaceDestinations({ enabledModules: MODULE_CODES, permissions: ["*"], role: "admin", isPlatformOwner: false });
    expect(items.some(item => item.path === "/inventory")).toBe(true);
    expect(items.some(item => item.platformOwnerOnly || item.path === "/command" || item.path === "/settings/ai-providers")).toBe(false);
  });
  it("shows only an employee's module permissions", () => {
    const items = workspaceDestinations({ enabledModules: ["dashboard", "inventory", "hr"], permissions: ["dashboard", "inventory"], role: "employee" });
    expect(items.some(item => item.path === "/inventory")).toBe(true);
    expect(items.some(item => item.path.startsWith("/hr"))).toBe(false);
    expect(items.some(item => item.path.startsWith("/admin"))).toBe(false);
  });
  it("never guesses roles or modules before server configuration arrives", () => {
    expect(workspaceDestinations({ enabledModules: [], permissions: [] })).toEqual([]);
    expect(primaryDestinations({ enabledModules: [], permissions: [] })).toEqual([]);
  });
  it("keeps the global owner separate from tenant work", () => {
    const items = workspaceDestinations({ enabledModules: MODULE_CODES, permissions: ["*"], role: "admin", isPlatformOwner: true });
    expect(items.every(item => item.platformOwnerOnly)).toBe(true);
    expect(primaryDestinations({ enabledModules: MODULE_CODES, permissions: ["*"], role: "admin", isPlatformOwner: true })).toEqual([]);
  });
  it("rejects owner, external, unrelated and completed task destinations", () => {
    const base = { taskId: "task", title: "Review stock", priority: "HIGH", status: "PENDING" };
    const tasks = ["/inventory", "/command", "https://other.invalid", "/hr", "/inventory?owner=true"].map(actionTarget => ({ ...base, actionTarget }));
    tasks.push({ ...base, status: "COMPLETED", actionTarget: "/inventory" });
    expect(visibleTasks(tasks, ["/inventory"])).toEqual([tasks[0]]);
  });
});

describe("capture first-photo startup", () => {
  const file = { type: "image/jpeg", size: 100 };
  it("uploads the selected photo against the server-created session in order", async () => {
    const steps: string[] = [];
    const create = vi.fn(async () => { steps.push("create"); return { sessionId: "new-session", plan: [{ key: "entrance_exterior" }] }; });
    const upload = vi.fn(async () => { steps.push("upload"); });
    await expect(beginCapture(file, create, upload)).resolves.toBe("new-session");
    expect(steps).toEqual(["create", "upload"]);
    expect(upload).toHaveBeenCalledWith("entrance_exterior", "new-session");
  });
  it("never uploads after failed session creation", async () => {
    const upload = vi.fn();
    await expect(beginCapture(file, async () => { throw new Error("FORBIDDEN"); }, upload)).rejects.toThrow("FORBIDDEN");
    expect(upload).not.toHaveBeenCalled();
  });
  it("rejects invalid images before creating an empty session", async () => {
    const create = vi.fn();
    await expect(beginCapture({ type: "application/pdf", size: 100 }, create, vi.fn())).rejects.toThrow("INVALID_FILE");
    await expect(beginCapture({ type: "image/jpeg", size: 9 * 1024 * 1024 }, create, vi.fn())).rejects.toThrow("INVALID_FILE");
    expect(create).not.toHaveBeenCalled();
  });
  it("surfaces upload failure and rejects malformed plans", async () => {
    const create = async () => ({ sessionId: "saved-session", plan: [{ key: "entrance_exterior" }] });
    await expect(beginCapture(file, create, async () => { throw new Error("UPLOAD_FAILED"); })).rejects.toThrow("UPLOAD_FAILED");
    const upload = vi.fn();
    await expect(beginCapture(file, async () => ({ sessionId: "saved", plan: [] }), upload)).rejects.toThrow("INVALID_PLAN");
    expect(upload).not.toHaveBeenCalled();
  });
});
