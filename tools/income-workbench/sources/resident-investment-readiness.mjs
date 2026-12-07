// Internal preparation checklist for an individual resident founder.
export const requirements = Object.freeze({
  activity: "مراجعة وصف النشاط المقترح",
  ownership: "مراجعة بيانات المؤسسين والملكية",
  support: "مطابقة خطاب الجهة الداعمة مع النشاط والملكية",
  identity: "مراجعة الجواز والإقامة",
  employer: "مراجعة خطاب عدم الممانعة من صاحب العمل",
  activityRules: "مراجعة الاشتراطات الخاصة بالنشاط",
});

export function residentInvestmentReadiness(reviewed = []) {
  const marked = new Set(reviewed);
  const dependencies = {
    support: ["activity", "ownership"],
    activityRules: ["activity"],
  };
  const items = Object.entries(requirements).map(([id, label]) => {
    const missing = (dependencies[id] ?? []).filter(key => !marked.has(key));
    return { id, label, missing, reviewed: marked.has(id) && missing.length === 0 };
  });
  return { items, readyForInternalReview: items.every(item => item.reviewed) };
}
