import { useState } from "react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import {
  TEMPLATE_STEPS,
  type CustomerTemplate,
} from "@shared/connection-setup";

export default function CustomerStepTemplates() {
  const access = trpc.modules.current.useQuery();
  const list = trpc.integrations.listTemplates.useQuery(undefined, {
    retry: 1,
  });
  const [name, setName] = useState("");
  const [steps, setSteps] = useState<CustomerTemplate["steps"]>([]);
  const save = trpc.integrations.saveTemplate.useMutation({
    onSuccess: () => {
      setName("");
      setSteps([]);
      void list.refetch();
    },
  });
  const available = TEMPLATE_STEPS.filter(step =>
    access.data?.enabledModules.includes(step.module)
  );
  return (
    <section
      className="space-y-4 rounded-2xl border bg-white p-5"
      aria-label="قوالب خطوات المؤسسة"
    >
      <h2 className="text-xl font-bold">إنشاء قوالب خطوات</h2>
      <p className="text-sm leading-7 text-slate-600">
        احفظ تسلسلًا قابلًا لإعادة الاستخدام من خدمات مؤسستك. القالب مسودة
        خطوات؛ كل خطوة تفتح صفحتها المحمية ولا تنفذ عملية تلقائيًا.
      </p>
      <Link to="/setup/template" className="block font-bold text-blue-700">
        اختيار قالب نشاط المؤسسة وإعداد خدماته
      </Link>
      {access.data?.access.role === "admin" && (
        <form
          className="space-y-3"
          onSubmit={e => {
            e.preventDefault();
            save.mutate({ name, steps });
          }}
        >
          <label className="block text-sm font-bold">
            اسم القالب
            <input
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={e => setName(e.target.value)}
              className="mt-1 block w-full rounded-xl border p-3"
            />
          </label>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm">
              اختر الخطوات بالترتيب المطلوب
            </legend>
            {available.map(step => (
              <label key={step.id} className="rounded-xl border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={steps.includes(step.id)}
                  onChange={e =>
                    setSteps(
                      e.target.checked
                        ? [...steps, step.id]
                        : steps.filter(s => s !== step.id)
                    )
                  }
                  className="ml-2"
                />
                {step.label}
                {steps.includes(step.id) && (
                  <span className="mr-2 text-blue-700">
                    {steps.indexOf(step.id) + 1}
                  </span>
                )}
              </label>
            ))}
          </fieldset>
          <button
            disabled={!steps.length || save.isPending}
            className="rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-50"
          >
            حفظ القالب
          </button>
        </form>
      )}
      {save.error && (
        <p role="alert" className="text-red-700">
          {save.error.message}
        </p>
      )}
      {save.isSuccess && (
        <p role="status" className="text-blue-700">
          حُفظ القالب على الخادم.
        </p>
      )}
      {list.isLoading && <p>جارٍ تحميل القوالب…</p>}
      {list.error && (
        <p role="alert" className="text-red-700">
          تعذر تحميل القوالب.
        </p>
      )}
      {list.data?.length === 0 && (
        <p className="text-sm text-slate-600">لا توجد قوالب محفوظة بعد.</p>
      )}
      {list.data?.map(template => (
        <article key={template.id} className="space-y-2 rounded-xl border p-4">
          <h3 className="font-bold">{template.name}</h3>
          <p className="text-xs text-slate-600">
            مسودة خطوات — لا تشغيل تلقائي
          </p>
          <ol className="list-inside list-decimal space-y-2">
            {template.steps.map(id => {
              const step = TEMPLATE_STEPS.find(s => s.id === id)!;
              return (
                <li key={id}>
                  {available.some(s => s.id === id) ? (
                    <Link to={step.path} className="text-blue-700">
                      {step.label}
                    </Link>
                  ) : (
                    <span>{step.label} — تحتاج صلاحية الخدمة</span>
                  )}
                </li>
              );
            })}
          </ol>
        </article>
      ))}
    </section>
  );
}
