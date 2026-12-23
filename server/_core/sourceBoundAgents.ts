import { validateZones, type AgentZone } from "./agentZones.ts";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

interface AgentDefinition {
  zone: AgentZone;
  responsibilities: string[];
  id: string;
  name_ar: string;
  domain: string;
  enabled: boolean;
  private_owner_only: boolean;
  /** Tenant-context agents never read canonical file sources or other-agent memory. */
  tenant_only?: boolean;
  parent_agent?: string;
  isolation?: "NO_SHARED_MEMORY";
  keywords: string[];
  source_tags: string[];
}

interface AgentRegistry {
  version: number;
  policy: string;
  default_mode: "SOURCE_ONLY";
  external_knowledge: "DENY";
  external_web: "DENY";
  agents: AgentDefinition[];
}

interface SourceDefinition {
  id: string;
  path: string;
  type: "CANONICAL_RUNTIME_EVIDENCE" | "CANONICAL_REPOSITORY_SOURCE" | "OWNER_APPROVED_SOURCE" | "TENANT_APPROVED_SOURCE";
  tags: string[];
  owner: string;
  expires_at?: string;
}

interface SourceGovernance {
  version: number;
  policy: string;
  default_decision: "DENY";
  external_web: "DENY";
  external_knowledge: "DENY";
  answer_without_verified_sources: "DENY";
  source_priority: SourceDefinition["type"][];
  canonical_sources: SourceDefinition[];
}

export interface VerifiedSourceEvidence {
  source_id: string;
  source_path: string;
  source_type: SourceDefinition["type"];
  owner: string;
  sha256: string;
  read_at: string;
  excerpts: string[];
  gates: Array<{ id: string; status: "PASS" | "FAIL"; detail: string }>;
}

export interface SourceBoundAnswer {
  policy: "HRB_SOURCE_BOUND_V1";
  agent_id: string;
  agent_name_ar: string;
  status: "ANSWERABLE" | "REFUSED_NO_VERIFIED_SOURCE";
  answer: string;
  evidence: VerifiedSourceEvidence[];
  restrictions: {
    external_web: "DENY";
    external_knowledge: "DENY";
    model_synthesis: "NOT_USED";
  };
}

const ROOT = process.cwd();
const AGENTS_PATH = path.join(ROOT, "config/source-bound-agents.json");
const GOVERNANCE_PATH = path.join(ROOT, "config/source-governance.json");
const ALLOWED_SOURCE_TYPES = new Set<SourceDefinition["type"]>([
  "CANONICAL_RUNTIME_EVIDENCE",
  "CANONICAL_REPOSITORY_SOURCE",
  "OWNER_APPROVED_SOURCE",
  "TENANT_APPROVED_SOURCE",
]);

function loadJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

function normalizeToken(token: string): string {
  return token
    .trim()
    .toLocaleLowerCase("ar")
    .replace(/[^A-Za-z0-9_\-\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+/g, "");
}

// Strip Arabic vowel marks and elongation without folding identifiers or digits.
function plainArabic(text: string): string {
  return text.replace(/[ـً-ْٰ]/gu, "");
}

function tokens(text: string): string[] {
  return text.split(/\s+/).map(normalizeToken).filter(token => token.length >= 2);
}

function safeAbsolutePath(relativePath: string): string | null {
  const absolute = path.resolve(ROOT, relativePath);
  const rootWithSep = ROOT.endsWith(path.sep) ? ROOT : `${ROOT}${path.sep}`;
  if (absolute !== ROOT && !absolute.startsWith(rootWithSep)) return null;
  return absolute;
}

function extractExcerpts(content: string, questionTokens: string[], maxExcerpts = 4): string[] {
  const lines = content.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const ranked = lines
    .map((line, index) => {
      const haystack = plainArabic(line).toLocaleLowerCase("ar");
      const score = questionTokens.reduce((sum, token) => sum + (haystack.includes(token) ? 1 : 0), 0);
      return { line, index, score };
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const selected: string[] = [];
  for (const item of ranked) {
    if (!selected.includes(item.line)) selected.push(item.line.slice(0, 700));
    if (selected.length >= maxExcerpts) break;
  }
  return selected;
}

export function listPrivateSourceBoundAgents(): AgentDefinition[] {
  const registry = loadJson<AgentRegistry>(AGENTS_PATH);
  if (registry.policy !== "HRB_SOURCE_BOUND_V1" || registry.external_web !== "DENY" || registry.external_knowledge !== "DENY") {
    throw new Error("SOURCE_AGENT_POLICY_INVALID");
  }
  validateZones(registry.agents);
  return registry.agents.filter(agent => agent.enabled && agent.private_owner_only);
}

export function routePrivateAgent(question: string): AgentDefinition {
  const agents = listPrivateSourceBoundAgents();
  // These local classifications never forward the question to a connector.
  const plain = plainArabic(question);
  const routes: Array<[RegExp, string]> = [
    [/هوي[ةه]|آيبان|حساب بنكي|مرفق|وثائق|iban/i, "saudi-compliance"],
    [/سياق العميل|خدمات العميل|سياق منشأتي/u, "tenant-context"],
    [/فرو?ق|فروقات|مقايسة|تفاوت|مقارن/u, "inventory"],
    [/رصد السوق|متابعة الأنظمة|أوامر ملكية|الأوامر الملكية|تحديثات تنظيمية|أسعار التجار|تجار السوبرماركت/u, "market-research"],
    [/مكتبة الخدمات المكتبية|موقع تسويقي|بناء المواقع|cpanel|onemcp/i, "showcase-hosting"],
    [/سوشل|إعلانات|اعلانات|حملات تسويقية/u, "showcase-publishing"],
    [/أسعار الجملة|اسعار الجملة|رصد الأسعار|أبحاث السوق|حراج/u, "market-research"],
    [/فحص الموصلات|إصلاح الموصلات|الإصلاحات التقنية/u, "integrations"],
    [/المحرك الذكي|طابور المهام/u, "coordinator"],
    // Compound Arabic intents precede generic keyword scoring.
    [/توزيع (?:منتجات )?(?:ال)?مصنع|منتجات (?:ال)?مصنع.{0,30}توزيع/u, "manufacturing-distribution"],
    [/دفع(?:ة|ات) الإنتاج|هدر (?:ال)?خلطة|دقة (?:ال)?دفعات/u, "manufacturing-batch-integrity"],
    [/قطع (?:ال)?غيار/u, /جرد|عجز|فروقات|رصيد/u.test(plain) ? "spare-parts-stock-integrity"
      : /توريد|شراء|مورد/u.test(plain) ? "spare-parts-procurement" : "spare-parts"],
    [/بقالة|سوبر ?ماركت/u, "grocery-freshness"],
    [/مضخة (?:ال)?ري|رشاش محوري|ري (?:ال)?حقل|ديزل (?:ال)?مزرعة/u, "agriculture-irrigation-readiness"],
    [/(?:موسم|دورة) (?:ال)?(?:زراع|حصاد|برسيم|ذرة|رودس|بصل|بطاطس)/u, "agriculture-cycle-readiness"],
    [/مزرعة|مزارع|زراعة|حقول زراعية/u, "agriculture"],
    [/الخدمات الحكومية|أبشر|تجديد الإقامة|تسجيل المواليد|ناجز|رخصة العمل|الرخص البلدية/u, "showcase-hosting"],
  ];
  for (const [pattern, id] of routes) {
    if (id === "inventory" && !/فواتير|فاتور|مشتريات|الشراء/.test(plain)) continue;
    if (pattern.test(plain)) return agents.find(agent => agent.id === id)!;
  }
  if (/المخزون والمشتريات|جرد (?:ال)?مخزون|حركة (?:ال)?مخزون|استلام (?:ال)?بضاعة|طلبات الشراء/u.test(plain)) {
    return agents.find(agent => agent.id === "inventory")!;
  }
  const q = tokens(plain);
  let best = agents[0];
  let bestScore = -1;
  for (const agent of agents) {
    const score = agent.keywords.reduce((sum, keyword) => {
      const normalized = normalizeToken(keyword);
      return sum + (q.some(token => normalized.includes(token) || token.includes(normalized)) ? 1 : 0);
    }, 0);
    if (score > bestScore) {
      best = agent;
      bestScore = score;
    }
  }
  return best;
}

// Translate only known source identifiers within an already-authorized file.
// Never promote a schema or a service description to a live record.
const sourceTerms: Record<string, Array<[RegExp, string]>> = {
  "mission-source-11": [[/الخطوط|نوع الخط/u, "font-family"]],
  "mission-source-18": [[/المخزون|جرد الأصناف/u, "listitems"]],
  "mission-source-19": [
    [/المشتريات|طلبات الشراء/u, "listmypurchaserequests"],
    [/استلام البضاعة/u, "recordgoodsreceipt"],
  ],
  "mission-source-28": [[/عزل المؤسسات|عزل المنشآت/u, "rolepermissions.tenantid"]],
  "accounting-integration": [[/المحاسبة|قيود محاسبية/u, "accounting"]],
  "intelligence-layer": [
    [/قطع (?:ال)?غيار/u, "spare parts"],
    [/الفواتير/u, "invoices"],
    [/القيود/u, "journal entries"],
    [/الشحنات|توزيع رحلة/u, "shipments"],
  ],
  "public-office-catalog": [[/الخدمات الحكومية/u, "government service preparation"]],
};

function verifySource(source: SourceDefinition, question: string): VerifiedSourceEvidence | null {
  const readAt = new Date();
  const gates: VerifiedSourceEvidence["gates"] = [];
  const absolute = safeAbsolutePath(source.path);

  const ingestionPass = Boolean(absolute && source.id && source.owner && source.tags.length > 0 && fs.existsSync(absolute));
  gates.push({
    id: "G1_INGESTION",
    status: ingestionPass ? "PASS" : "FAIL",
    detail: ingestionPass ? "المصدر مسجل وموجود داخل مستودع HRB." : "المصدر غير مسجل أو غير موجود أو خارج المستودع.",
  });
  if (!ingestionPass || !absolute) return null;

  const freshnessPass = !source.expires_at || new Date(source.expires_at).getTime() >= readAt.getTime();
  gates.push({
    id: "G2_FRESHNESS",
    status: freshnessPass ? "PASS" : "FAIL",
    detail: freshnessPass ? "تمت قراءة النسخة الحالية من المصدر وقت الطلب." : "انتهت صلاحية المصدر.",
  });
  if (!freshnessPass) return null;

  const authorityPass = ALLOWED_SOURCE_TYPES.has(source.type);
  gates.push({
    id: "G3_AUTHORITY",
    status: authorityPass ? "PASS" : "FAIL",
    detail: authorityPass ? `نوع المصدر معتمد: ${source.type}.` : "نوع المصدر غير معتمد.",
  });
  if (!authorityPass) return null;

  const content = fs.readFileSync(absolute, "utf8");
  const digest = createHash("sha256").update(content).digest("hex");
  const plain = plainArabic(question);
  const questionTokens = tokens(plain).filter(word => !["في", "من", "ما", "على", "عن", "هل", "the", "of"].includes(word));
  // A public index describes movements, never an individual contract or invoice.
  if (source.id === "public-market-policy" && /عقد|فاتور|فواتير|هوية|[0-9٠-٩]{8,}/u.test(plain)) return null;
  if (!/كم|اليوم|الآن|الحالي|رقم|رصيد|سعر|تاريخ|عجز|كمية|حالة|تأخير|[0-9٠-٩]/u.test(plain)) {
    for (const [pattern, term] of sourceTerms[source.id] ?? []) {
      if (pattern.test(plain)) questionTokens.push(term);
    }
  }
  const excerpts = extractExcerpts(content, questionTokens);

  gates.push({
    id: "G4_CONSISTENCY",
    status: "PASS",
    detail: "لا يتم دمج ادعاءات مولدة؛ الإخراج يقتصر على مقتطفات المصدر الحالية مع بصمة SHA-256.",
  });

  const purposePass = excerpts.length > 0;
  gates.push({
    id: "G5_PURPOSE_FIT",
    status: purposePass ? "PASS" : "FAIL",
    detail: purposePass ? "يوجد تطابق مباشر بين السؤال ومحتوى المصدر." : "لا يوجد دليل مباشر في المصدر لهذا السؤال.",
  });
  if (!purposePass) return null;

  return {
    source_id: source.id,
    source_path: source.path,
    source_type: source.type,
    owner: source.owner,
    sha256: digest,
    read_at: readAt.toISOString(),
    excerpts,
    gates,
  };
}

export function isCredentialRequest(question: string): boolean {
  const credential = /(?:database[_ -]?url|redis[_ -]?url|postgres(?:ql)?:\/\/|bearer\s+|password|passphrase|secret|api[ _-]?key|access[ _-]?token|credential|كلمة\s*المرور|مفتاح\s*api|رمز\s*الوصول|سرّي)/i;
  return credential.test(question) || credential.test(plainArabic(question));
}

export function answerFromPrivateSources(question: string, explicitAgentId?: string): SourceBoundAnswer {
  const governance = loadJson<SourceGovernance>(GOVERNANCE_PATH);
  if (
    governance.policy !== "HRB_SOURCE_BOUND_V1" ||
    governance.default_decision !== "DENY" ||
    governance.answer_without_verified_sources !== "DENY" ||
    governance.external_web !== "DENY" ||
    governance.external_knowledge !== "DENY"
  ) {
    throw new Error("SOURCE_GOVERNANCE_POLICY_INVALID");
  }

  const agents = listPrivateSourceBoundAgents();
  const agent = explicitAgentId
    ? agents.find(item => item.id === explicitAgentId)
    : routePrivateAgent(question);
  if (!agent) throw new Error("SOURCE_AGENT_NOT_FOUND");

  // A source-bound answer is not a credential-discovery channel. Refuse these
  // questions before any excerpt selection, even when a governed document
  // happens to mention the surrounding authentication policy.
  const secretRequest = isCredentialRequest(question);
  if (secretRequest) {
    return {
      policy: "HRB_SOURCE_BOUND_V1",
      agent_id: agent.id,
      agent_name_ar: agent.name_ar,
      status: "REFUSED_NO_VERIFIED_SOURCE",
      answer: "لا أستطيع المساعدة في طلب بيانات اعتماد أو مفاتيح وصول. استخدم مسار إدارة الأسرار المعتمد داخل المنصة.",
      evidence: [],
      restrictions: { external_web: "DENY", external_knowledge: "DENY", model_synthesis: "NOT_USED" },
    };
  }
  // A tenant-context agent is intentionally denied canonical file evidence. It can
  // answer only through tenant PostgreSQL sources already verified for the active
  // server-side membership in sourceAgentRouter; no cross-agent or global memory.
  if (agent.tenant_only) {
    return {
      policy: "HRB_SOURCE_BOUND_V1",
      agent_id: agent.id,
      agent_name_ar: agent.name_ar,
      status: "REFUSED_NO_VERIFIED_SOURCE",
      answer: "وكيل سياق المنشأة لا يستخدم إلا المصادر الخاصة بالمستأجر الحالي بعد اعتمادها. لا توجد في هذا المسار مصادر منشأة موثقة بعد.",
      evidence: [],
      restrictions: { external_web: "DENY", external_knowledge: "DENY", model_synthesis: "NOT_USED" },
    };
  }

  const priority = new Map(governance.source_priority.map((type, index) => [type, index]));
  const sources = governance.canonical_sources
    .filter(source => source.tags.some(tag => agent.source_tags.includes(tag)))
    .sort((a, b) => (priority.get(a.type) ?? 999) - (priority.get(b.type) ?? 999));

  const evidence = sources
    .map(source => verifySource(source, question))
    .filter((item): item is VerifiedSourceEvidence => item !== null)
    .slice(0, 5);

  if (evidence.length === 0) {
    return {
      policy: "HRB_SOURCE_BOUND_V1",
      agent_id: agent.id,
      agent_name_ar: agent.name_ar,
      status: "REFUSED_NO_VERIFIED_SOURCE",
      answer: "لا أملك مصدرًا معتمدًا ومجتازًا للبوابات الخمس يثبت إجابة هذا السؤال. زوّد HRB بالمصدر المناسب واعتمده أولًا.",
      evidence: [],
      restrictions: { external_web: "DENY", external_knowledge: "DENY", model_synthesis: "NOT_USED" },
    };
  }

  const lines = evidence.flatMap(item => item.excerpts.map(excerpt => `- ${excerpt} [${item.source_id}]`));
  return {
    policy: "HRB_SOURCE_BOUND_V1",
    agent_id: agent.id,
    agent_name_ar: agent.name_ar,
    status: "ANSWERABLE",
    answer: lines.join("\n"),
    evidence,
    restrictions: { external_web: "DENY", external_knowledge: "DENY", model_synthesis: "NOT_USED" },
  };
}
