import { useState } from "react";
import { trpc } from "@/lib/trpc";

export default function CustomerRecognitionPage() {
  const status = trpc.customerRecognition.status.useQuery();
  const recognize = trpc.customerRecognition.recognize.useMutation();
  const saveSummary = trpc.customerRecognition.saveSummary.useMutation();
  const addActivity = trpc.customerRecognition.addManualActivity.useMutation();
  const [identifier, setIdentifier] = useState("");
  const [legalName, setLegalName] = useState("");
  const [sector, setSector] = useState("");
  const [city, setCity] = useState("");
  const [disclosed, setDisclosed] = useState("");
  const [activityName, setActivityName] = useState("");
  const [activityNote, setActivityNote] = useState("");
  const [error, setError] = useState("");
  const record = recognize.data;

  async function refresh(recognitionId: string) {
    await recognize.mutateAsync({ identifier });
    return recognitionId;
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <section className="mx-auto max-w-4xl space-y-5">
        <header className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
          <p className="text-xs font-bold text-blue-700">استقبال العميل</p>
          <h1 className="mt-1 text-2xl font-black text-slate-950">تعرّف على العميل برقم الهوية أو السجل الموحد</h1>
          <p className="mt-2 text-sm leading-7 text-slate-600">
            الرقم يُحفظ كبصمة داخل المؤسسة فقط. لا يُرسل إلى واثق ولا إلى جهة حكومية.
          </p>
        </header>

        <section className="grid gap-3 md:grid-cols-2">
          {(status.data?.capabilities ?? []).map(item => (
            <article key={item.id} className="rounded-xl border bg-white p-4">
              <h2 className="font-bold text-slate-900">{item.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{item.label}</p>
            </article>
          ))}
        </section>

        <form
          className="rounded-2xl border bg-white p-5 shadow-sm"
          onSubmit={event => {
            event.preventDefault();
            setError("");
            recognize.mutate({ identifier }, { onError: err => setError(err.message) });
          }}
        >
          <label className="block text-sm font-semibold text-slate-800">
            رقم الهوية أو السجل الموحد
            <input
              value={identifier}
              onChange={event => setIdentifier(event.target.value)}
              className="mt-2 w-full rounded-xl border px-3 py-2"
              inputMode="numeric"
              dir="ltr"
              placeholder="10 أرقام"
            />
          </label>
          <button type="submit" className="mt-4 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white" disabled={recognize.isPending}>
            تعرّف محلي
          </button>
        </form>

        {error ? <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}

        {record ? (
          <section className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-800">نوع الرقم: {record.identifierKind}</p>
            <p className="text-sm text-slate-600">السحب الحكومي: لم يُنفَّذ. واثق: لم يُستدعَ.</p>
            <form
              className="grid gap-3 md:grid-cols-2"
              onSubmit={event => {
                event.preventDefault();
                setError("");
                saveSummary.mutate({
                  recognitionId: record.recognitionId,
                  legalName,
                  sector,
                  city,
                  disclosedActivities: disclosed.split("\n").map(line => line.trim()).filter(Boolean),
                }, {
                  onSuccess: () => { void refresh(record.recognitionId); },
                  onError: err => setError(err.message),
                });
              }}
            >
              <label className="text-sm font-semibold">اسم المنشأة<input value={legalName} onChange={event => setLegalName(event.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-semibold">النشاط<input value={sector} onChange={event => setSector(event.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" placeholder="المقاولات" /></label>
              <label className="text-sm font-semibold">المدينة<input value={city} onChange={event => setCity(event.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-semibold md:col-span-2">أنشطة الكشف، كل نشاط في سطر<textarea value={disclosed} onChange={event => setDisclosed(event.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" rows={3} /></label>
              <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">حفظ الملخص اليدوي</button>
            </form>

            <form
              className="grid gap-3"
              onSubmit={event => {
                event.preventDefault();
                setError("");
                addActivity.mutate({
                  recognitionId: record.recognitionId,
                  name: activityName,
                  note: activityNote || undefined,
                }, {
                  onSuccess: () => {
                    setActivityName("");
                    setActivityNote("");
                    void refresh(record.recognitionId);
                  },
                  onError: err => setError(err.message),
                });
              }}
            >
              <h2 className="font-bold">إضافة يدوية لما لم يرد في الكشف</h2>
              <input value={activityName} onChange={event => setActivityName(event.target.value)} className="rounded-xl border px-3 py-2" placeholder="نشاط جديد أو سيُضاف غداً" />
              <input value={activityNote} onChange={event => setActivityNote(event.target.value)} className="rounded-xl border px-3 py-2" placeholder="ملاحظة" />
              <button type="submit" className="rounded-xl border border-blue-700 px-4 py-2 text-sm font-bold text-blue-800">إضافة النشاط أو الملاحظة</button>
            </form>

            <ul className="space-y-2">
              {record.activities.map(activity => (
                <li key={`${activity.source}-${activity.name}`} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  {activity.name} · {activity.source === "MANUAL" ? "يدوي" : "من الكشف"}
                  {activity.note ? ` · ${activity.note}` : ""}
                </li>
              ))}
            </ul>
            <ul className="space-y-2">
              {record.alerts.map(alert => (
                <li key={`${alert.code}-${alert.message}`} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">{alert.message}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </section>
    </main>
  );
}
