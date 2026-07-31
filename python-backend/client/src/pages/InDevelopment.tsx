import { Construction } from "lucide-react";

interface Props {
  module: string;
  description?: string;
}

/**
 * Fail-honest placeholder for modules that have no verified operational flow yet.
 * Legacy descriptions are accepted for compatibility but intentionally not rendered,
 * because many asserted a backend connection that has not been proven.
 */
export default function InDevelopment({ module }: Props) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6" dir="rtl">
      <section className="w-full max-w-xl rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          <Construction className="h-8 w-8" />
        </div>
        <h1 className="text-xl font-bold text-gray-900">{module}</h1>
        <p className="mt-3 text-sm font-semibold text-amber-800">الوحدة غير جاهزة للتشغيل</p>
        <p className="mt-2 text-sm leading-7 text-gray-600">
          لا تعرض هذه الشاشة بيانات تشغيلية، ولا تنفذ أزرارًا أو إجراءات، ولا تُعد متصلة بواجهة خلفية معتمدة حتى يكتمل نموذج البيانات والـAPI والاختبارات الخاصة بها.
        </p>
      </section>
    </div>
  );
}
