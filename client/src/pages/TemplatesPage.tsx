import CustomerStepTemplates from "@/components/CustomerStepTemplates";

export default function TemplatesPage() {
  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-6" dir="rtl">
      <div className="mx-auto max-w-5xl space-y-4">
        <header className="rounded-2xl border border-blue-100 bg-white p-5">
          <h1 className="text-2xl font-black text-slate-950">قوالب المؤسسة</h1>
          <p className="mt-2 text-sm leading-7 text-slate-600">أنشئ تسلسلاً محفوظاً من خدمات HRB المفعلة لحسابك. كل خطوة تفتح وجهتها الفعلية ولا تنفذ أثراً خارجياً تلقائياً.</p>
        </header>
        <CustomerStepTemplates />
      </div>
    </main>
  );
}
