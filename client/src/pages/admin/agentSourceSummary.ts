type Evidence = { source_path?: string; source_id?: string; excerpts?: string[] };
type SourceResult = {
  status?: string;
  agent_id?: string;
  answer?: string;
  evidence?: Evidence[];
  pg_evidence?: unknown[];
};

/** Summarize the origin and limits of the result. Do not interpret a task objective as a completed action. */
export function agentSourceSummary(result: SourceResult) {
  const files = result.evidence ?? [];
  const tenantCount = result.pg_evidence?.length ?? 0;
  const count = files.length + tenantCount;
  if (result.status === "ANSWERABLE" && count) {
    const guide = files[0];
    const excerpt = guide?.excerpts;
    if (result.agent_id === "coordinator" && count === 1 && guide?.source_id === "mission-source-32" &&
        guide.source_path === "config/source-bound-agents.json" &&
        Array.isArray(excerpt) && excerpt.length === 4 &&
        excerpt.every(line => typeof line === "string" && !/[{}]/.test(line)) &&
        result.answer === excerpt.join("\n")) {
      return {count, title:"أدوات إلياس وحدود صلاحياته",next:result.answer};
    }
    const labels = new Set<string>();
    for (const item of files) {
      switch (item.source_path) {
        case "docs/operations/TASK_LEDGER.json": labels.add("سجل المهام"); break;
        case "config/source-bound-agents.json": labels.add("دليل المختصين"); break;
        case "docs/operations/CURRENT_STATE.md": labels.add("تقرير التشغيل"); break;
        default: labels.add("ملفات مَدار");
      }
    }
    if (tenantCount) labels.add("مصادر المنشأة");
    return {
      count,
      title: "عُثر على تطابق في " + [...labels].join(" و"),
      next: "راجع المقتطفات وحدّد اسم الخدمة أو رقم المهمة لتضييق البحث. وجود تطابق لا يثبت التنفيذ أو الجاهزية.",
    };
  }
  if (result.status === "REFUSED_NO_VERIFIED_SOURCE") {
    if (result.answer?.includes("مفاتيح وصول")) {
      return { count: 0, title: "بيانات الدخول محمية", next: "استخدم إعدادات الاتصال المعتمدة. لا تكتب كلمة مرور أو مفتاحًا في السؤال." };
    }
    if (result.answer?.includes("وكيل سياق المنشأة")) {
      return { count: 0, title: "لا يوجد مصدر معتمد متاح لهذه المنشأة", next: "راجع عضوية المنشأة واعتماد مصادرها في الحساب الصحيح." };
    }
    return { count: 0, title: "لم نجد مصدرًا معتمدًا يجيب عن سؤالك", next: "حدّد الخدمة واختر المختص المناسب. إذا كان السؤال عن الصلاحيات، راجع حالة القنوات في مساحة تنفيذ المالك أدناه." };
  }
  if (result.status === "GOVERNANCE_ERROR") {
    return { count: 0, title: "تعذّر التحقق من سياسة المصادر", next: "اطلب من مسؤول المنصة مراجعة سياسة اعتماد المصادر قبل إعادة البحث." };
  }
  if (result.status === "AGENT_NOT_FOUND") {
    return { count: 0, title: "تعذّر تحديد المختص", next: "اختر مختصًا من القائمة ثم أعد البحث." };
  }
  return { count: 0, title: "لم يمكن توثيق النتيجة", next: "أعد البحث أو راجع التفاصيل مع مسؤول المنصة." };
}
