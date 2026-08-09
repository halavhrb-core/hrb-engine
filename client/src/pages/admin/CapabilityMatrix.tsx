import { Bot, CheckCircle2, CircleDashed, LockKeyhole, Shield, Wrench } from "lucide-react";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const capabilities = [
  { name: "صيانة المنصة", agent: "وكيل الصيانة", api: true, ui: true, workflow: true, tests: true, status: "VERIFYING", note: "تشخيص قائم على السجل والفحص الحي؛ لا ينفذ إجراءً حساسًا تلقائيًا." },
  { name: "المحاسبة", agent: "المستشار المحاسبي", api: true, ui: true, workflow: false, tests: false, status: "LOCKED", note: "مغلق للبيانات الحقيقية حتى اكتمال عزل جميع استعلامات المحاسبة." },
  { name: "الامتثال السعودي", agent: "وكيل الأنظمة والخصوصية", api: false, ui: true, workflow: false, tests: true, status: "BASELINE", note: "إرشادي مبني على مصادر رسمية؛ لا يقدم قرارًا قانونيًا ملزمًا." },
  { name: "الخدمات اللوجستية", agent: "المستشار اللوجستي", api: true, ui: true, workflow: false, tests: false, status: "LOCKED", note: "واجهة موجودة؛ AI الإنتاجي والتتبع الحقيقي ينتظران القبول النظامي." },
  { name: "قطع الغيار", agent: "وكيل قطع الغيار", api: true, ui: true, workflow: false, tests: false, status: "SCHEMA_READY", note: "المخطط موجود؛ دورة البيع والمخزون والمحاسبة E2E غير مكتملة." },
  { name: "التكاملات والمفاتيح", agent: "وكيل التكامل", api: true, ui: true, workflow: true, tests: false, status: "VERIFYING", note: "الموصلات تُفعل لكل مؤسسة وبعد مراجعة الخصوصية والصلاحيات." },
  { name: "بحث الأسواق والأسعار", agent: "وكيل أبحاث السوق", api: false, ui: true, workflow: false, tests: false, status: "PLANNED", note: "يتطلب مصادر مرخصة وسياسة حفظ مصدر وتاريخ كل سعر." },
  { name: "خرائط Google", agent: "وكيل المواقع والمسارات", api: true, ui: true, workflow: false, tests: false, status: "CONFIG_REQUIRED", note: "الكود مستقل عن Forge؛ يحتاج مفتاح Google مقيدًا لـ hrb.it.com." },
  { name: "الصوت والتحويل النصي", agent: "وكيل الصوت", api: true, ui: true, workflow: false, tests: true, status: "GATED", note: "يتطلب قبول المؤسسة وموافقة المستخدم وتخزين HRB ومزودًا معتمدًا." },
  { name: "الاشتراكات", agent: "وكيل الباقات", api: true, ui: true, workflow: false, tests: false, status: "POLICY_READY", note: "تجربة افتراضية 90 يومًا ولا يوجد خصم تلقائي." },
];

const statusClass: Record<string, string> = {
  VERIFYING: "border-blue-500/40 text-blue-600",
  BASELINE: "border-violet-500/40 text-violet-600",
  SCHEMA_READY: "border-cyan-500/40 text-cyan-600",
  PLANNED: "border-gray-500/40 text-gray-600",
  CONFIG_REQUIRED: "border-amber-500/40 text-amber-600",
  GATED: "border-amber-500/40 text-amber-600",
  POLICY_READY: "border-green-500/40 text-green-600",
  LOCKED: "border-red-500/40 text-red-600",
};

export default function CapabilityMatrix() {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8">جاري التحقق...</div>;
  if (!user || user.role !== "admin") {
    return <div className="flex min-h-screen items-center justify-center gap-3" dir="rtl"><Shield className="h-8 w-8 text-red-600" />هذه الشاشة لمالك HRB فقط.</div>;
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-8" dir="rtl">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Bot className="h-7 w-7 text-primary" />HRB Capability Matrix</h1>
          <p className="mt-2 max-w-3xl leading-7 text-muted-foreground">
            مصفوفة صريحة لكل قدرة: واجهة، API، Workflow، وكيل، اختبارات، وحالة القبول. لا تعني تسمية الوكيل أنه جاهز إنتاجيًا.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/platform"><Button variant="outline"><Wrench className="ml-2 h-4 w-4" />بوابة المالك</Button></Link>
          <Link href="/subscription"><Button>سياسة الاشتراك</Button></Link>
        </div>
      </header>

      <section className="grid gap-4 lg:grid-cols-2">
        {capabilities.map(capability => (
          <Card key={capability.name}>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base">{capability.name}</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">{capability.agent}</p>
                </div>
                <Badge variant="outline" className={statusClass[capability.status]}>{capability.status}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs">
                {[['API', capability.api], ['واجهة', capability.ui], ['Workflow', capability.workflow], ['اختبارات', capability.tests]].map(([label, ready]) => (
                  <span key={String(label)} className="inline-flex items-center gap-1 rounded-full border px-2 py-1">
                    {ready ? <CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> : <CircleDashed className="h-3.5 w-3.5 text-gray-400" />}{String(label)}
                  </span>
                ))}
              </div>
              <p className="text-sm leading-6 text-muted-foreground">{capability.note}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card className="border-amber-500/40 bg-amber-500/5">
        <CardContent className="flex items-start gap-3 pt-6 text-sm leading-7">
          <LockKeyhole className="mt-1 h-5 w-5 shrink-0 text-amber-600" />
          تظل كل قدرة تتعامل مع بيانات حقيقية تحت بوابة القبول النظامي، حتى إن ظهرت واجهتها أو كان لها وكيل أو API.
        </CardContent>
      </Card>
    </main>
  );
}
