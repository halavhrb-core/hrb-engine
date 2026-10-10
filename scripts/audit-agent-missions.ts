import fs from "node:fs";
import { listPrivateSourceBoundAgents, answerFromPrivateSources } from "../server/_core/sourceBoundAgents.ts";
import { AGENT_MISSIONS, runMissionSourceAudit } from "../server/_core/agentMissions.ts";

const roles = listPrivateSourceBoundAgents();
const registry = roles.map(agent => {
  const question = "HRB " + agent.name_ar + " " + agent.keywords.slice(0, 3).join(" ");
  const result = answerFromPrivateSources(question, agent.id);
  return { agentId: agent.id, status: result.status, evidenceCount: result.evidence.length, modelStatus: "UNVERIFIED" };
});
const report = {
  checkedAt: new Date().toISOString(),
  mode: "SOURCE_AUDIT_ONLY",
  liveModelsVerified: 0,
  externalCalls: 0,
  businessWrites: 0,
  registry,
  missions: AGENT_MISSIONS.map(mission => runMissionSourceAudit(mission.id)),
};
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ agents: registry.length, answerableSources: registry.filter(row => row.status === "ANSWERABLE").length, sourceAudits: report.missions.length, missingSourceMissions: report.missions.filter(row => row.status !== "SOURCE_AUDITED").map(row => row.missionId), liveModelsVerified: 0 }));
