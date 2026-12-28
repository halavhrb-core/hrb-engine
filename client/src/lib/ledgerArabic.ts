// Translate only exact historic wording. Unknown records retain their original evidence.
const phrases = new Map<string, string>([
  ["Close ten current-code gaps on an independent branch, each marked done only after its Vitest output", "إصلاح عشرة نواقص وظيفية على فرع مستقل وتوثيق اختبار كل إصلاح"],
  ["Branch is not merged and nothing was deployed.", "وقت تسجيل الملاحظة، لم يُدمج الفرع ولم تُنشر تغييراته."],
  ["Asset migration 0072 is still not applied on HRB705.", "ورد في السجل أن تحديث قاعدة بيانات الأصول 0072 لم يُطبَّق على الخادم وقتها."],
  ["Add a tenant-scoped asset register, a 147-row CSV import that rejects duplicates, a permissioned API, and an append-only movement log", "إضافة سجل أصول مستقل لكل مؤسسة، مع استيراد 147 صفًا ومنع التكرار وضبط الصلاحيات وتوثيق الحركات"],
  ["Migration is not applied on HRB705.", "لم يكن تحديث قاعدة البيانات مطبقًا على الخادم عند التوثيق."],
  ["The 147 rows are synthetic. No customer asset file was available.", "استُخدم 147 صفًا تجريبيًا. لم يتوفر ملف أصول عميل."],
  ["Inventory named HRB services with a live connector probe and no invented costs", "حصر خدمات المنصة وفحص الوصلات وتوثيق التكاليف المثبتة"],
  ["Public HTTPS to hrb.it.com timed out during TLS from this environment.", "انتهت مهلة الاتصال المشفّر بموقع مَدار من بيئة الاختبار وقتها."],
  ["Track Barq work and guard distinct operations without rejecting operation 251", "متابعة أعمال برق وفصل العمليات مع السماح بالعملية 251"],
  ["n8n Postgres schema lookup refused the connection twice. No live installation or caller execution.", "رفضت قاعدة البيانات اتصال الأتمتة مرتين، ولم يثبت تثبيت المسار أو تنفيذه."],
  ["Reuse accounting agent as ledger action workspace rather than chat", "تجهيز مساحة عمل لدفتر القيود باستخدام وكيل المحاسبة"],
  ["Standalone target not identified", "لم تُحدد وجهة مستقلة للتشغيل."],
  ["Full CI, browser, durable storage, live search connectors pending", "بقي فحص البناء والمتصفح والتخزين الدائم ووصلات البحث المباشر."],
]);

export function ledgerArabic(text: string) {
  return phrases.get(text) ?? text;
}
