import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_MISSIONS, missionCatalog, runMissionSourceAudit } from "./agentMissions";
import { listPrivateSourceBoundAgents } from "./sourceBoundAgents";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("bounded owner agent missions", () => {
  it("preserves every existing registered source agent and assigns every mission to one", () => {
    const agents = listPrivateSourceBoundAgents();
    const ids = new Set(agents.map(agent => agent.id));
    for (const id of ["accounting", "integrations", "manufacturing", "tenant-context", "logistics-dispatch", "agriculture-irrigation-readiness"]) expect(ids.has(id)).toBe(true);
    expect(new Set(AGENT_MISSIONS.map(mission => mission.id)).size).toBe(29);
    for (const mission of AGENT_MISSIONS) expect(ids.has(mission.agentId)).toBe(true);
  });
  it("limits new mission profiles to their dedicated source paths", () => {
    const governance = JSON.parse(fs.readFileSync("config/source-governance.json", "utf8"));
    for (const agent of listPrivateSourceBoundAgents().filter(a => a.source_tags.some(tag => tag.startsWith("mission-")))) {
      const mission = AGENT_MISSIONS.find(m => m.agentId === agent.id)!;
      expect(agent.source_tags).toContain(`mission-${agent.id}`);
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
    const skills = JSON.parse(fs.readFileSync("autonomy/sectors/knowledge.json", "utf8"));
    expect(new Set(roles.map(r => r.agentId)).size).toBe(29);
    for (const role of roles) {
      expect(role.preferredEngineSlot).toBe("local:" + skills[role.agentId].operation);
      const receipt = runMissionSourceAudit(role.id);
      expect(receipt.status, role.id).toBe("SOURCE_AUDITED");
      expect(receipt.evidence.length).toBeGreaterThan(0);
      expect(receipt.evidence.every(e => e.sha256 && e.bytes > 0)).toBe(true);
    }
    expect(roles.find(role => role.id === "quality")?.preferredEngineSlot).toBe("local:review");
    expect(roles.find(role => role.id === "coordinator")?.preferredEngineSlot).toBe("local:planProjects");
    expect(roles.find(role => role.id === "homepage")?.agentId).not.toBe(roles.find(role => role.id === "quality")?.agentId);
  });
});
