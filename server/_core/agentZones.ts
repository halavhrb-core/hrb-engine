/** The registry cannot grant itself permissions by changing a zone label. */
export const ZONES = {
  sovereign: [
    "accounting", "saudi-compliance", "logistics", "logistics-dispatch", "fleet-readiness",
    "spare-parts", "spare-parts-stock-integrity", "spare-parts-procurement", "grocery-freshness",
    "manufacturing", "manufacturing-batch-integrity", "manufacturing-distribution",
    "agriculture", "agriculture-cycle-readiness", "agriculture-irrigation-readiness",
    "customer-onboarding", "tenant-context", "cameras", "smart-capture", "inventory",
    "preventive-maintenance", "hr",
  ],
  control: ["coordinator", "quality-review", "platform-maintenance", "integrations", "ai-automation", "market-research"],
  showcase: ["homepage", "showcase-hosting", "showcase-publishing"],
} as const;
export type AgentZone = keyof typeof ZONES;
const index = new Map<string, AgentZone>();
for (const zone of Object.keys(ZONES) as AgentZone[]) {
  for (const id of ZONES[zone]) {
    if (index.has(id)) throw new Error("SOURCE_AGENT_DUPLICATE");
    index.set(id, zone);
  }
}
export function zoneOf(id: string): AgentZone {
  const zone = index.get(id);
  if (!zone) throw new Error("SOURCE_AGENT_NOT_FOUND");
  return zone;
}
export function isDammamRuntime() {
  return process.env.HRB_RUNTIME_ZONE === "sovereign" && process.env.GOOGLE_CLOUD_REGION === "me-central2";
}
export function validateZones(agents: Array<{id: string; zone: AgentZone; parent_agent?: string; isolation?: string; private_owner_only: boolean; enabled: boolean}>) {
  if (agents.length !== index.size || new Set(agents.map(a => a.id)).size !== index.size ||
      agents.some(a => zoneOf(a.id) !== a.zone || !a.enabled || !a.private_owner_only ||
        a.isolation !== "NO_SHARED_MEMORY" || (a.parent_agent && zoneOf(a.parent_agent) !== a.zone))) {
    throw new Error("SOURCE_AGENT_POLICY_INVALID");
  }
}
