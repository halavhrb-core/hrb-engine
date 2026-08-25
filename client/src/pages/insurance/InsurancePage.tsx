import { useState } from "react";
import { AlertCircle, FileText, LockKeyhole, Shield, ShieldAlert } from "lucide-react";

type InsuranceTab = "overview" | "activation" | "claims" | "policy";

const TABS: ReadonlyArray<{ id: InsuranceTab; label: string }> = [
  { id: "overview", label: "نظرة الحوكمة" },
  { id: "activation", label: "تفعيل التغطية" },
  { id: "claims", label: "المطالبات" },
  { id: "policy", label: "الوثيقة" },
];

/**
 * The logistics module is allowed to expose the insurance entry point, but it
 * must never manufacture a policy, shipment, OTP receipt, claim, insurer, or
 * coverage amount in the browser. Until a tenant-scoped insurer integration
 * exists, this screen is deliberately an honest non-operational boundary.
 */
export default function InsurancePage() {
  const [activeTab, setActiveTab] = useState<InsuranceTab>("overview");

  return (
    <div className="mx-auto max-w-5xl p-6" dir="rtl">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600">
          <Shield className="h-6 w-6 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-gray-900">حوكمة تأمين الشحنات</h1>
          <p className="mt-1 text-sm text-gray-500">
            لا يتم إصدار أو تفعيل تغطية أو مطالبة من الواجهة قبل ربط شركة التأمين وقناة تحقق خادمية معتمدة.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5">
          <AlertCircle className="h-4 w-4 text-amber-700" />
          <span className="text-sm font-medium text-amber-800">غير مهيأ للتشغيل</span>
        </div>
      </header>

      <div className="mb-6 flex flex-wrap gap-2 border-b border-gray-200">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <section className="space-y-5">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h2 className="font-semibold text-amber-900">INSURANCE_INTEGRATION_NOT_CONFIGURED</h2>
                <p className="mt-2 text-sm leading-6 text-amber-800">
                  لا توجد في المنصة وثيقة مثبتة، أو شركة تأمين مرتبطة، أو مرجع تغطية، أو تفعيل شحنات، أو مطالبة قابلة للعرض لهذا المستأجر.
                  لا تُعد هذه الشاشة بديلاً عن وثيقة تأمين صادرة من شركة تأمين مرخّصة أو عن موافقة نظامية موثقة.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                title: "الوثيقة",
                detail: "غير متاحة حتى استلام مرجع وثيقة معتمد ومقيد بالمستأجر.",
                icon: FileText,
              },
              {
                title: "التغطية والشحنات",
                detail: "لا تُعرض أرقام أو قيم أو حالات شحنات قبل مصدر خادمي موثق.",
                icon: Shield,
              },
              {
                title: "التحقق والتدقيق",
                detail: "يلزم موفر تحقق خادمي وسجل تدقيق قبل قبول أي تفعيل أو مطالبة.",
                icon: LockKeyhole,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="rounded-xl border border-gray-200 bg-white p-4">
                  <Icon className="mb-3 h-5 w-5 text-blue-600" />
                  <h3 className="font-semibold text-gray-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-gray-600">{item.detail}</p>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === "activation" && (
        <section className="rounded-xl border border-gray-200 bg-white p-6 text-center">
          <LockKeyhole className="mx-auto mb-3 h-10 w-10 text-gray-400" />
          <h2 className="font-semibold text-gray-900">التفعيل مقفل بأمان</h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-gray-600">
            لن يتم قبول رقم شحنة أو قيمة بضاعة أو رقم جوال أو رمز تحقق في المتصفح. يتطلب هذا المسار ربطاً خادمياً مقيداً بالمستأجر مع شركة التأمين وموفر تحقق وسجل تدقيق قبل تفعيله.
          </p>
          <button type="button" disabled className="mt-5 rounded-lg bg-gray-200 px-4 py-2 text-sm font-medium text-gray-500">
            التفعيل غير متاح حتى اكتمال التكامل المعتمد
          </button>
        </section>
      )}

      {activeTab === "claims" && (
        <section className="rounded-xl border border-gray-200 bg-white p-6 text-center">
          <FileText className="mx-auto mb-3 h-10 w-10 text-gray-300" />
          <h2 className="font-semibold text-gray-900">لا توجد مطالبات قابلة للعرض</h2>
          <p className="mt-2 text-sm text-gray-600">
            لا يتم عرض أو إنشاء مطالبات تجريبية. ستظهر المطالبات فقط بعد مصدر خادمي موثق وتفويض مناسب وسجل تدقيق.
          </p>
        </section>
      )}

      {activeTab === "policy" && (
        <section className="rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="font-semibold text-gray-900">متطلبات الربط قبل تشغيل الوثيقة</h2>
          <ol className="mt-4 list-decimal space-y-3 pr-5 text-sm leading-6 text-gray-700">
            <li>توثيق وثيقة الناقل من شركة تأمين مرخّصة وربطها بالمستأجر الصحيح.</li>
            <li>إتاحة واجهة خادمية موثقة لإسناد التغطية والتحقق من حالة الشحنة دون كشف بيانات شخصية في المتصفح.</li>
            <li>تسجيل كل طلب وتفويض ونتيجة في سجل تدقيق غير قابل للحذف مع بوابة القبول النظامي للبيانات.</li>
          </ol>
        </section>
      )}
    </div>
  );
}
