type Mission = { id: string; agentId: string; sourcePaths: string[] };
export type MissionReceipt = {
  runId: string;
  checkedAt: string;
  files: number;
  missing: string[];
};

const runIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const digestPattern = /^[a-f0-9]{64}$/i;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Keep only a display receipt. Reject partial batches, duplicate IDs and evidence
// inconsistent with the catalog instead of treating an HTTP response as success.
export function readMissionReceipts(
  response: unknown, missions: Mission[], batch: boolean,
): Map<string, MissionReceipt> | null {
  const rows = batch ? record(response) && response.scope === "business" && response.receipts : [response];
  if (!Array.isArray(rows) || !rows.length || rows.length !== missions.length) return null;
  const receipts = new Map<string, MissionReceipt>();
  const runs = new Set<string>();
  for (const row of rows) {
    if (!record(row)) return null;
    const mission = missions.find(item => item.id === row.missionId);
    if (!mission || mission.agentId !== row.agentId || receipts.has(mission.id)
      || row.executionMode !== "SOURCE_AUDIT_ONLY" || row.modelBinding !== "UNVERIFIED"
      || row.externalCalls !== 0 || row.businessWrites !== 0 || row.scheduling !== "NOT_STARTED"
      || typeof row.runId !== "string" || !runIdPattern.test(row.runId) || runs.has(row.runId)
      || typeof row.checkedAt !== "string" || !Number.isFinite(Date.parse(row.checkedAt))
      || !Array.isArray(row.evidence) || !row.evidence.length
      || row.evidence.length !== mission.sourcePaths.length) return null;
    const expected = new Set(mission.sourcePaths);
    const missing: string[] = [];
    for (const file of row.evidence) {
      if (!record(file) || typeof file.path !== "string" || !expected.delete(file.path)) return null;
      if (file.status === "MISSING" && file.sha256 === null && file.bytes === 0) {
        missing.push(file.path);
      } else if (file.status !== "PRESENT" || typeof file.sha256 !== "string" || !digestPattern.test(file.sha256)
        || typeof file.bytes !== "number" || !Number.isSafeInteger(file.bytes) || file.bytes < 0) return null;
    }
    if (row.status !== (missing.length ? "BLOCKED_MISSING_SOURCE" : "SOURCE_AUDITED")) return null;
    receipts.set(mission.id, { runId: row.runId, checkedAt: row.checkedAt, files: row.evidence.length, missing });
    runs.add(row.runId);
  }
  return receipts;
}
