import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_MISSIONS, missionCatalog, runMissionSourceAudit, auditBusinessSources } from "./agentMissions";
import { listPrivateSourceBoundAgents } from "./sourceBoundAgents";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("bounded owner agent missions", () => {
  it("preserves every existing registered source agent and assigns every mission to one", () => {
    const agents = listPrivateSourceBoundAgents();
    const ids = new Set(agents.map(agent => agent.id));
    for (const id of ["accounting", "integrations", "manufacturing", "tenant-context", "logistics-dispatch", "agriculture-irrigation-readiness"]) expect(ids.has(id)).toBe(true);
    expect(new Set(AGENT_MISSIONS.map(mission => mission.id)).size).toBe(17);
    for (const mission of AGENT_MISSIONS) expect(ids.has(mission.agentId)).toBe(true);
  });
  it("limits new mission profiles to their dedicated source paths", () => {
    const governance = JSON.parse(fs.readFileSync("config/source-governance.json", "utf8"));
    for (const agent of listPrivateSourceBoundAgents().filter(a => a.source_tags.some(tag => tag.startsWith("mission-")))) {
      const mission = AGENT_MISSIONS.find(m => m.agentId === agent.id)!;
      expect(agent.source_tags).toEqual([`mission-${agent.id}`]);
      const paths = governance.canonical_sources.filter((s: any) => s.tags.includes(`mission-${agent.id}`)).map((s: any) => s.path);
      expect(paths.sort()).toEqual([...mission.sourcePaths].sort());
    }
  });
  it("does not promote registered roles or source receipts into healthy models or schedules", () => {
    for (const mission of missionCatalog()) {
      expect(mission.modelBinding).toBe("UNVERIFIED");
      expect(mission.scheduling).toBe("NOT_STARTED");
    }
    const receipt = runMissionSourceAudit("homepage");
    expect(receipt.status).toBe("SOURCE_AUDITED");
    expect(receipt.modelBinding).toBe("UNVERIFIED");
    expect(receipt.scheduling).toBe("NOT_STARTED");
    expect(receipt.externalCalls).toBe(0);
    expect(receipt.businessWrites).toBe(0);
  });
  it("returns timestamped digest evidence without copying repository content or using a provider", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const receipt = runMissionSourceAudit("accounting");
    expect(Number.isFinite(Date.parse(receipt.checkedAt))).toBe(true);
    expect(receipt.runId).toMatch(/^[a-f0-9-]{36}$/);
    expect(receipt.evidence.every(item => /^[a-f0-9]{64}$/.test(item.sha256 ?? ""))).toBe(true);
    expect(receipt.evidence.every(item => !("content" in item))).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("blocks a missing source without claiming success", () => {
    vi.spyOn(fs, "existsSync").mockReturnValue(false);
    const receipt = runMissionSourceAudit("cameras");
    expect(receipt.status).toBe("BLOCKED_MISSING_SOURCE");
    expect(receipt.evidence.every(item => item.sha256 === null)).toBe(true);
  });
  it("rejects unknown missions instead of reading a caller-provided path", () => {
    expect(() => runMissionSourceAudit("../../.env")).toThrow("MISSION_NOT_FOUND");
  });
  it("rejects allowlisted source symlinks escaping the repository", () => {
    const root = fs.realpathSync(process.cwd());
    vi.spyOn(fs, "realpathSync").mockImplementation((file: any) => path.resolve(String(file)) === path.resolve(process.cwd()) ? root : "/outside/source.ts");
    expect(() => runMissionSourceAudit("homepage")).toThrow("MISSION_SOURCE_OUTSIDE_REPOSITORY");
  });
  it("keeps the reviewer and coordinator independent from the analysis slot", () => {
    const roles = missionCatalog();
    expect(roles.find(role => role.id === "quality")?.preferredEngineSlot).toBe("gemini-flash-2");
    expect(roles.find(role => role.id === "coordinator")?.preferredEngineSlot).toBe("chatgpt-coordinator");
    expect(roles.find(role => role.id === "homepage")?.agentId).not.toBe(roles.find(role => role.id === "quality")?.agentId);
  });
});

describe("business-only source receipt batch", () => {
  it.each([undefined,"","office","house","farm"])("rejects scope %s before reading any files",scope=>{
    vi.stubEnv("HRB_APP_SCOPE",scope);
    const read=vi.spyOn(fs,"readFileSync");
    expect(()=>auditBusinessSources()).toThrow("BUSINESS_SCOPE_REQUIRED");
    expect(read).not.toHaveBeenCalled();
  });
  it("uses distinct read-only receipts for all and only Madar tasks",()=>{
    vi.stubEnv("HRB_APP_SCOPE","business");
    const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
    const batch=auditBusinessSources();
    expect(batch.scope).toBe("business");
    expect(batch.receipts).toHaveLength(15);
    expect(new Set(batch.receipts.map(r=>r.runId)).size).toBe(15);
    expect(batch.receipts.every(r=>r.status==="SOURCE_AUDITED" && r.businessWrites===0 &&
      r.externalCalls===0 && r.scheduling==="NOT_STARTED" && r.modelBinding==="UNVERIFIED" &&
      r.evidence.every(file=>file.status==="PRESENT" && !("content" in file)))).toBe(true);
    expect(batch.receipts.some(r=>r.evidence.some(file=>file.path.includes("office-services")))).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("propagates incomplete evidence for the exact affected task",()=>{
    vi.stubEnv("HRB_APP_SCOPE","business");
    const real=fs.existsSync;
    vi.spyOn(fs,"existsSync").mockImplementation(p=>String(p).endsWith("AccountingDashboard.tsx")?false:real(p));
    expect(auditBusinessSources().receipts.filter(r=>r.status==="BLOCKED_MISSING_SOURCE").map(r=>r.missionId)).toEqual(["accounting"]);
  });
});
