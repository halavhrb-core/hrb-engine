export type Gate = "VERIFIED" | "FAILED" | "NOT_VERIFIED";
export const READINESS_GATES = [
  "LEDGER_INTEGRITY",
  "TENANT_ISOLATION",
  "PERFORMANCE",
  "RECOVERY",
  "ZATCA",
  "COVERAGE",
  "REAL_CUSTOMERS",
] as const;
export type Evidence = { status: Gate; checkedAt?: Date; reference?: string };
export function readiness(
  evidence: Partial<Record<(typeof READINESS_GATES)[number], Evidence>>
) {
  const gates = Object.fromEntries(
    READINESS_GATES.map(name => [
      name,
      evidence[name] ?? { status: "NOT_VERIFIED" },
    ])
  ) as Record<(typeof READINESS_GATES)[number], Evidence>;
  return {
    gates,
    overallReady: Object.values(gates).every(x => x.status === "VERIFIED"),
    lastEvidenceTimestamp:
      Object.values(gates)
        .map(x => x.checkedAt?.getTime() ?? 0)
        .reduce((a, b) => Math.max(a, b), 0) || null,
  };
}

export const RECOVERY_DEFAULTS = Object.freeze({
  backupStatus: "NOT_VERIFIED",
  restoreTest: "NOT_VERIFIED",
  encryptedMetadata: true,
});
