export const EXECUTION_TRUTH_TERMS = {
  COMMAND: { labelAr: "أمر", doesNotProveAr: "لا يثبت أن التنفيذ بدأ." },
  ATTEMPT: { labelAr: "محاولة", doesNotProveAr: "لا تثبت نجاح النتيجة أو حفظها." },
  RECEIPT: { labelAr: "إيصال", doesNotProveAr: "يثبت نتيجة محددة فقط ولا يثبت الاتصال أو النشر." },
  SIMULATION: { labelAr: "محاكاة", doesNotProveAr: "لا تمثل أثرًا تجاريًا أو ماليًا أو بيانات عميل." },
  ENABLED: { labelAr: "مفعل", doesNotProveAr: "لا يثبت المصادقة أو جولة اتصال ناجحة." },
  CONNECTED: { labelAr: "متصل", doesNotProveAr: "لا يثبت اجتياز الاختبارات أو النشر." },
  TESTED: { labelAr: "مختبر", doesNotProveAr: "يخص نطاق الاختبار المسجل ولا يثبت الإنتاج." },
  PUBLISHED: { labelAr: "منشور", doesNotProveAr: "لا يثبت سلامة الإنتاج دون تطابق الهوية وإيصال الوجهة." },
} as const;

export type ExecutionTruthCode = keyof typeof EXECUTION_TRUTH_TERMS;
export type ExecutionTestScope = "SOURCE_CONTRACT" | "POSTGRESQL" | "HTTP" | "BROWSER" | "END_TO_END";

export type ExecutionTruthInput = {
  commandRef: string;
  attempted: boolean;
  receiptRef?: string | null;
  simulation: boolean;
  enabledEvidenceRef?: string | null;
  connection?: { authenticated: boolean; roundTrip: boolean; receiptRef?: string | null };
  test?: {
    scope: ExecutionTestScope;
    declared: number;
    executed: number;
    passed: number;
    receiptRef?: string | null;
  };
  publication?: {
    target?: string | null;
    deployedSha?: string | null;
    observedSha?: string | null;
    receiptRef?: string | null;
  };
};

function cleanRef(value: string | null | undefined, code: string): string | null {
  const clean = value?.trim() ?? "";
  if (!clean) return null;
  if (clean.length > 256 || /[\u0000-\u001f]/.test(clean)) throw new Error(`EXECUTION_TRUTH_${code}_INVALID`);
  return clean;
}

function term(code: ExecutionTruthCode, verified: boolean, evidenceRef: string | null, detail?: Record<string, unknown>) {
  return { code, ...EXECUTION_TRUTH_TERMS[code], verified, evidenceRef, ...(detail ? { detail } : {}) };
}

export function buildExecutionTruth(input: ExecutionTruthInput) {
  const commandRef = cleanRef(input.commandRef, "COMMAND_REF");
  if (!commandRef) throw new Error("EXECUTION_TRUTH_COMMAND_REF_REQUIRED");
  const receiptRef = cleanRef(input.receiptRef, "RECEIPT_REF");
  if (receiptRef && !input.attempted) throw new Error("EXECUTION_TRUTH_RECEIPT_WITHOUT_ATTEMPT");

  const enabledRef = cleanRef(input.enabledEvidenceRef, "ENABLED_REF");
  const connectionRef = cleanRef(input.connection?.receiptRef, "CONNECTION_REF");
  const connected = Boolean(input.connection?.authenticated && input.connection?.roundTrip && connectionRef);

  let tested = false;
  let testRef: string | null = null;
  let testDetail: Record<string, unknown> | undefined;
  if (input.test) {
    const { declared, executed, passed, scope } = input.test;
    if (![declared, executed, passed].every(Number.isSafeInteger) || declared < 0 || executed < 0 || passed < 0 || passed > executed || executed > declared) {
      throw new Error("EXECUTION_TRUTH_TEST_COUNTS_INVALID");
    }
    testRef = cleanRef(input.test.receiptRef, "TEST_REF");
    tested = executed > 0 && passed === executed && Boolean(testRef);
    testDetail = { scope, declared, executed, passed };
  }

  const publicationRef = cleanRef(input.publication?.receiptRef, "PUBLICATION_REF");
  const target = cleanRef(input.publication?.target, "PUBLICATION_TARGET");
  const deployedSha = cleanRef(input.publication?.deployedSha, "DEPLOYED_SHA");
  const observedSha = cleanRef(input.publication?.observedSha, "OBSERVED_SHA");
  const published = Boolean(target && publicationRef && deployedSha && observedSha && deployedSha === observedSha);

  return {
    dictionaryVersion: 1 as const,
    stages: {
      command: term("COMMAND", true, commandRef),
      attempt: term("ATTEMPT", input.attempted, receiptRef ?? commandRef),
      receipt: term("RECEIPT", Boolean(receiptRef), receiptRef),
      simulation: term("SIMULATION", input.simulation, receiptRef ?? commandRef),
      enabled: term("ENABLED", Boolean(enabledRef), enabledRef),
      connected: term("CONNECTED", connected, connected ? connectionRef : null),
      tested: term("TESTED", tested, tested ? testRef : null, testDetail),
      published: term("PUBLISHED", published, published ? publicationRef : null, { target, deployedSha, observedSha }),
    },
  };
}
