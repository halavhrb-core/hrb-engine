export type GateState = "pass" | "blocked" | "external_input_required";

export interface ReadinessGate {
  readonly id: string;
  readonly label: string;
  readonly state: GateState;
  readonly evidence?: string;
  readonly requiredForLaunch: boolean;
}

export interface ReadinessReport {
  readonly launchable: boolean;
  readonly score: number;
  readonly passed: number;
  readonly totalRequired: number;
  readonly blockers: readonly string[];
  readonly externalInputs: readonly string[];
}

export class ReadinessError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "ReadinessError";
  }
}

export function evaluateReadiness(gates: readonly ReadinessGate[]): ReadinessReport {
  if (gates.length === 0) {
    throw new ReadinessError("READINESS_GATES_REQUIRED", "At least one readiness gate is required");
  }
  const ids = new Set<string>();
  for (const gate of gates) {
    if (gate.id.trim() === "" || gate.label.trim() === "") {
      throw new ReadinessError("READINESS_GATE_INVALID", "Gate id and label are required");
    }
    if (ids.has(gate.id)) {
      throw new ReadinessError("READINESS_GATE_DUPLICATE", "Duplicate readiness gate: " + gate.id);
    }
    ids.add(gate.id);
    if (gate.state === "pass" && (!gate.evidence || gate.evidence.trim() === "")) {
      throw new ReadinessError(
        "READINESS_EVIDENCE_REQUIRED",
        "Passing gate " + gate.id + " must cite immutable evidence"
      );
    }
  }

  const required = gates.filter((gate) => gate.requiredForLaunch);
  const passed = required.filter((gate) => gate.state === "pass").length;
  const blockers = required.filter((gate) => gate.state === "blocked").map((gate) => gate.id);
  const externalInputs = required
    .filter((gate) => gate.state === "external_input_required")
    .map((gate) => gate.id);

  return Object.freeze({
    launchable: required.length > 0 && passed === required.length,
    score: required.length === 0 ? 0 : Math.floor((passed * 100) / required.length),
    passed,
    totalRequired: required.length,
    blockers: Object.freeze(blockers),
    externalInputs: Object.freeze(externalInputs)
  });
}
