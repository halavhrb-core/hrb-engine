export type GateState = "pass" | "blocked" | "external_input_required";
export type Locale = "ar" | "en";

export interface LocalizedLabel {
  readonly ar: string;
  readonly en: string;
}

export interface ReadinessGate {
  readonly id: string;
  readonly label: string | LocalizedLabel;
  readonly state: GateState;
  readonly evidence?: string;
  readonly requiredForLaunch: boolean;
}

export interface ReadinessPolicy {
  readonly requiredGateIds: readonly string[];
  readonly requiredLocales?: readonly Locale[];
}

export interface ReadinessReport {
  readonly launchable: boolean;
  readonly score: number;
  readonly passed: number;
  readonly totalRequired: number;
  readonly blockers: readonly string[];
  readonly externalInputs: readonly string[];
  readonly missingGates: readonly string[];
  readonly missingTranslations: readonly string[];
}

export class ReadinessError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "ReadinessError";
  }
}

const IMMUTABLE_EVIDENCE = /^(?:sha256:[a-f0-9]{64}|git:[a-f0-9]{40})$/i;

function hasLabel(label: string | LocalizedLabel, locale: Locale): boolean {
  return typeof label === "string" ? label.trim() !== "" : label[locale].trim() !== "";
}

export function evaluateReadiness(
  gates: readonly ReadinessGate[],
  policy?: ReadinessPolicy
): ReadinessReport {
  if (gates.length === 0) {
    throw new ReadinessError("READINESS_GATES_REQUIRED", "At least one readiness gate is required");
  }
  const ids = new Set<string>();
  for (const gate of gates) {
    if (gate.id.trim() === "" || !hasLabel(gate.label, "en")) {
      throw new ReadinessError("READINESS_GATE_INVALID", "Gate id and label are required");
    }
    if (ids.has(gate.id)) {
      throw new ReadinessError("READINESS_GATE_DUPLICATE", "Duplicate readiness gate: " + gate.id);
    }
    ids.add(gate.id);
    if (gate.state === "pass" && (!gate.evidence || !IMMUTABLE_EVIDENCE.test(gate.evidence))) {
      throw new ReadinessError(
        "READINESS_EVIDENCE_INVALID",
        "Passing gate " + gate.id + " must cite a SHA-256 digest or Git commit"
      );
    }
  }

  const policyIds = policy?.requiredGateIds ?? [];
  if (new Set(policyIds).size !== policyIds.length) {
    throw new ReadinessError("READINESS_POLICY_DUPLICATE", "Policy contains duplicate gate ids");
  }
  const missingGates = policyIds.filter((id) => !ids.has(id));
  const requiredLocales = policy?.requiredLocales ?? [];
  const missingTranslations = gates
    .filter((gate) => gate.requiredForLaunch)
    .flatMap((gate) =>
      requiredLocales
        .filter((locale) => !hasLabel(gate.label, locale))
        .map((locale) => `${gate.id}:${locale}`)
    );

  const required = gates.filter((gate) => gate.requiredForLaunch);
  const passed = required.filter((gate) => gate.state === "pass").length;
  const blockers = required.filter((gate) => gate.state === "blocked").map((gate) => gate.id);
  const externalInputs = required
    .filter((gate) => gate.state === "external_input_required")
    .map((gate) => gate.id);

  return Object.freeze({
    launchable:
      required.length > 0 &&
      passed === required.length &&
      missingGates.length === 0 &&
      missingTranslations.length === 0,
    score: required.length === 0 ? 0 : Math.floor((passed * 100) / required.length),
    passed,
    totalRequired: required.length,
    blockers: Object.freeze(blockers),
    externalInputs: Object.freeze(externalInputs),
    missingGates: Object.freeze(missingGates),
    missingTranslations: Object.freeze(missingTranslations)
  });
}
