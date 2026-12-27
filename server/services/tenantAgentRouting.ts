import { TENANT_COMMANDS, type TenantCommandReply } from "../../shared/tenant-commands.ts";
import { isTenantAgentInvocation, parseTenantAgentInvocation } from "../../shared/tenant-agent-intent.ts";

// Capabilities are obtained from the authenticated tRPC context, never the user's text.
type Scope = {
  tenantId: string;
  user: { status?: string | null; tenantId?: string | null; role?: string };
  admit(): Promise<void>;
  dashboard(): Promise<{ tenantId: string; enabledModules: string[]; permissions: string[] }>;
  maintenance(): Promise<{ tenantId: string }>;
  readiness(): Promise<{ tenantId: string; active: boolean; ready: number; total: number }>;
};

const urgent = /حريق|دخان|يدخن|شرر|صعق|تماس كهرب|رائح[ةه] (?:غاز|احتراق)|تسرب (?:ال)?غاز|لهب|احتجاز|\bsmoke\b/;
const service = /صيان[هة]|اعطال|عطل|تعطل|تبريد|ثلاج|مكيف|فريزر/;
const platformIssue = /منص[هة]|تسجيل الدخول|تطبيق مدار|جاهزي[هة] مدار|خدم[هة] مدار/;
const brand = /(?:^|[ ،:])(?:مدار|hrb)(?:$|[ ،:؟.])/;
const technician = /(?:استدعاء|استدعي?|اطلب|طلب|ارسل|استدعوا|حجز|جهز)\s+(?:(?:ال)?طلب\s+)?(?:ال)?فني(?:ا)?(?=$|[\s،,:؛؟.!-])/;
const cooling = /ثلاج|تبريد|فريزر/;
const equipment = [
  { match: cooling, asset: "تبريد", specialist: "فني تبريد", done: "استقرار الحرارة ضمن النطاق المعتمد وتوثيق القراءة والتحقق من المخزون المتأثر" },
  { match: /تكييف|مكيف/, asset: "تكييف", specialist: "فني تكييف", done: "استقرار التكييف وتحقق مسؤول الموقع من الأداء" },
  { match: /كامير|كامر[اة]|\bcctv\b/, asset: "كاميرات", specialist: "فني أنظمة مراقبة", done: "التحقق محليًا من استقرار الصورة دون مشاركة التسجيلات" },
  { match: /طابع|طباعة/, asset: "طباعة", specialist: "فني طابعات", done: "نجاح طباعة صفحة اختبار خالية من بيانات العملاء" },
  { match: /نق(?:ط[ةه]|اط) (?:ال)?بيع|كاشير|جهاز (?:ال)?دفع|\bpos\b/, asset: "نقاط بيع", specialist: "فني نقاط بيع", done: "اجتياز فحص الجهاز باختبار غير مالي دون خصم أي مبلغ" },
  { match: /شبك[هة]|راوتر|موزع|انترنت|واي ?فاي|\bwi-?fi\b/, asset: "شبكة", specialist: "فني شبكات", done: "استقرار الاتصال من الجهاز المتأثر وفق اختبار المنشأة" },
  { match: /كمبيوتر|حاسب|حاسوب/, asset: "حاسب", specialist: "فني حاسب", done: "نجاح بدء التشغيل وفحص الوظيفة المتأثرة" },
];
const symptoms = [
  { match: /لا (?:تبرد|يبرد)|ضعف (?:ال)?تبريد|ارتفاع (?:ال)?حرار/, label: "خلل في التبريد أو الحرارة" },
  { match: /لا (?:تطبع|يطبع)|انحشار/, label: "تعذّر الطباعة" },
  { match: /بلا صور|لا (?:تظهر|توجد) صور|(?:انقطاع|انقطعت) (?:ال)?صور|صور[هة] سوداء/, label: "غياب الصورة" },
  { match: /انقطاع|انقطع|لا يتصل|لا تتصل|يفصل|تقطع|متقطع/, label: "انقطاع أو عدم استقرار الاتصال" },
  { match: /توقف|لا يعمل|لا تعمل|ما يشتغل|ما تشتغل|تعطل/, label: "توقف عن العمل" },
  { match: /بطء|بطيء|بطيئ/, label: "بطء الأداء" },
];
const groups = [
  { module: "inventory", name: "المخزون", match: /مخزون|مستودع|صنف|اصناف/ },
  { module: "monitoring", name: "المراقبة", match: /كامير|مراقب|جهاز|اجهز|بث/ },
  { module: "locations", name: "المواقع والمسح", match: /موقع|مواقع|مسح|جول[هة]/ },
  { module: "accounting", name: "المحاسبة", match: /محاسب|ميزان|الدخل|مالي[هة]/ },
];

function triage(text: string): string {
  const next = urgent.test(text)
    ? "خطر محتمل. ابتعد عن مصدر الخطر وأبعد الآخرين إن كان ذلك آمنًا. اتصل بالطوارئ المحلية من مكان آمن ولا تنتظر رد المحادثة."
    : cooling.test(text)
      ? "أولوية عاجلة للتبريد. راجع آخر قراءة موثوقة ووقت انقطاع التبريد واتبع خطة المنشأة لحماية المخزون. أبلغ فني التبريد."
      : "حدّد الأصل والفرع، وقت ظهور العطل، أثره على التشغيل، وأي مؤشر خطر ظاهر. أحِل البلاغ إلى مسؤول الموقع وفق إجراءات المنشأة.";
  return "صيانة أجهزة المنشأة\n" + next + "\nهذا فرز أولي فقط. لم يُفتح أمر عمل ولم يُستدعَ فنّي.";
}

function technicianDraft(detail: string, device: typeof equipment[number] | undefined): string | null {
  // Allowlisted classifications only. No customer text, contact, identifier or address.
  const symptom = symptoms.find(entry => entry.match.test(detail))?.label;
  if (!device && !symptom) return null;
  const impact = /توقف كامل|توقف العمل|تعطل كامل|توقف(?:ت)? [^،.]{0,35}بالكامل/.test(detail) ? "توقف كامل مبلّغ عنه"
    : /جزئي/.test(detail) ? "توقف جزئي مبلّغ عنه" : "غير محدد";
  return [
    "مسودة طلب استدعاء فني لأجهزة المنشأة تنتظر اعتماد مدير المنشأة.",
    "نوع الجهاز — " + (device?.asset ?? "يُحدّد داخليًا"),
    "التخصص المقترح — " + (device?.specialist ?? "فني تشخيص أولي"),
    "العَرَض المبلّغ عنه — " + (symptom ?? "يُحدّد داخليًا"),
    "أثر العطل — " + impact,
    "الأولوية المقترحة — " + (cooling.test(detail) || impact.startsWith("توقف كامل") ? "عاجلة" : impact.startsWith("توقف جزئي") ? "متوسطة" : "تحتاج تقييمًا"),
    "المطلوب — فحص الجهاز وتقدير تكلفة الإصلاح قبل بدء العمل.",
    "معيار إغلاق الطلب — " + (device?.done ?? "تأكيد عودة الوظيفة المتأثرة باختبار محلي") + ".",
    "يُستكمل داخليًا قبل الاعتماد — الفرع (...)، رقم الأصل (...)، وقت ظهور العطل (...)، وقت الزيارة المقترح (...).",
    "لم تُحفظ المسودة ولم تُرسل. لم يُستدعَ فنّي ولم يُفتح أمر عمل.",
  ].join("\n");
}

const local = (response: string, status = "LOCAL_READY"): TenantCommandReply => ({
  response, status, provider: "HRB Internal", correlationId: null,
});
const blocked = () => local("تعذّر التحقق من صلاحية هذا الطلب داخل مؤسستك. لم يُنفَّذ إجراء.", "BLOCKED");

// Never trust the browser to remove a local turn. Also handle a truncated first reply.
export function withoutTenantAgentHistory<T extends { role: string; content: string }>(history: readonly T[]): T[] {
  let localTurn = false;
  return history.filter(item => {
    const delegated = isTenantAgentInvocation(item.content) || item.content.split(/\r?\n/).some(isTenantAgentInvocation);
    if (item.role === "user") localTurn = delegated;
    return !localTurn && !delegated && item.content !== blocked().response;
  });
}

/** Read-only selection. No model, owner agents, command execution, or client-provided scope. */
export async function routeTenantAgent(message: string, scope: Scope): Promise<TenantCommandReply | null> {
  const intent = parseTenantAgentInvocation(message);
  if (!intent) return null;
  const { user, tenantId } = scope;
  if (!tenantId || /^(?:platform|default|1)$/i.test(tenantId) ||
      user.tenantId !== tenantId || user.status !== "active") return blocked();
  await scope.admit();
  const access = await scope.dashboard();
  if (access.tenantId !== tenantId || !access.enabledModules.includes("dashboard") ||
      !access.permissions.includes("dashboard")) return blocked();

  const { detail, role } = intent;
  const lead = role === "engine" ? "وكيل المحرّك الذكي" : role === "dispatcher" ? "مسؤول الاستدعاءات" : "مسؤول الصيانة";
  const chain = role === "engine" ? lead + " ← مسؤول الاستدعاءات" : lead;
  const maintenance = access.enabledModules.includes("maintenance") && access.permissions.includes("inventory");
  const draft = technician.test(detail);
  const device = equipment.find(entry => entry.match.test(detail));
  const hazard = urgent.test(detail);
  if (!hazard && (platformIssue.test(detail) || (!device && brand.test(detail)))) {
    // Tenant-only service health, distinct from equipment and platform administration.
    const state = await scope.readiness();
    if (state.tenantId !== tenantId || !state.active) return blocked();
    return local([
      chain + " — صيانة مَدار التقنية",
      "حساب المنشأة نشط. " + (state.total ? "اكتمل من خطوات الإعداد " + state.ready + " من " + state.total + "." : "حالة الإعداد غير متحققة."),
      "هذا فحص لتهيئة حساب المنشأة فقط. لم يُجرَ إصلاح ولم يُفتح بلاغ.",
      draft ? "استدعاء فني الأجهزة مسار مستقل. حدّد نوع الجهاز في طلب منفصل." : "لتشخيص المشكلة حدّد الشاشة المتأثرة ووقت ظهور الخطأ دون بيانات دخول.",
    ].join("\n"), "PLATFORM_CHECK");
  }
  if (role === "maintenance" || draft || service.test(detail) || hazard || (device && symptoms.some(s => s.match.test(detail)))) {
    if (!maintenance || (await scope.maintenance()).tenantId !== tenantId) return blocked();
    if (draft && !hazard) {
      const body = technicianDraft(detail, device);
      return body ? local(chain + "\n" + body, "DRAFT_FOR_APPROVAL")
        : local(chain + "\nحدّد نوع الجهاز أو وصف العطل في طلب واحد، مثل «مسؤول الاستدعاءات، جهّز طلب استدعاء فني لكاميرا بلا صورة». لا ترفق بيانات اتصال. لم يُرسل طلب.");
    }
    return local(chain + (role === "maintenance" ? "" : " ← مسؤول الصيانة") + "\n" + triage(detail));
  }

  // Mirror tenantCommandExecution's package, permission and write filters for display.
  // A later explicit command is always re-authorized by its native handler.
  const wanted = groups.filter(group => group.match.test(detail));
  const lines: string[] = [];
  if (!wanted.length) lines.push("لفحص تهيئة الحساب اكتب «مسؤول الصيانة، افحص جاهزية مَدار».");
  if (!wanted.length && maintenance) lines.push("للأجهزة اكتب «مسؤول الصيانة» مع وصف العطل أو «مسؤول الاستدعاءات، جهّز طلب استدعاء فني» مع نوع الجهاز.");
  for (const group of wanted.length ? wanted : groups) {
    if (!access.enabledModules.includes(group.module) || !access.permissions.includes(group.module)) continue;
    const labels = TENANT_COMMANDS
      .filter(command => command.module === group.module && (!command.writes || user.role === "admin"))
      .map(command => "«" + command.label + "»");
    if (labels.length) lines.push(group.name + " — " + labels.join("، "));
  }
  if (!lines.length) return blocked();
  return local([chain, ...lines, "اختر أمرًا واحدًا وأرسله في رسالة مستقلة. لم تُنفَّذ أي عملية."].join("\n"));
}
