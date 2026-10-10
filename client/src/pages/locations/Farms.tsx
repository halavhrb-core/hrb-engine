import { useState } from "react";
import { trpc } from "@/lib/trpc";

export default function Farms() {
  const utils = trpc.useUtils();
  const fields = trpc.agriculture.listFields.useQuery(undefined, { retry: 1 });
  const cycles = trpc.agriculture.listCycles.useQuery(undefined, { retry: 1 });

  const [fieldCode, setFieldCode] = useState("");
  const [fieldName, setFieldName] = useState("");
  const [region, setRegion] = useState("");
  const [area, setArea] = useState("");
  const [irrigation, setIrrigation] = useState<"" | "PIVOT" | "DRIP" | "FLOOD" | "OTHER">("");

  const [cycleCode, setCycleCode] = useState("");
  const [fieldId, setFieldId] = useState("");
  const [cropType, setCropType] = useState("");
  const [cultivationMode, setCultivationMode] = useState<"CONTINUOUS" | "SEASONAL">("SEASONAL");
  const [plantedAt, setPlantedAt] = useState("");
  const [expectedHarvestAt, setExpectedHarvestAt] = useState("");

  const createField = trpc.agriculture.createField.useMutation({
    async onSuccess() {
      setFieldCode("");
      setFieldName("");
      setRegion("");
      setArea("");
      setIrrigation("");
      await utils.agriculture.listFields.invalidate();
    },
  });

  const createCycle = trpc.agriculture.createCycle.useMutation({
    async onSuccess() {
      setCycleCode("");
      setCropType("");
      setCultivationMode("SEASONAL");
      setPlantedAt("");
      setExpectedHarvestAt("");
      await Promise.all([
        utils.agriculture.listCycles.invalidate(),
        utils.agriculture.listFields.invalidate(),
      ]);
    },
  });

  return (
    <main className="space-y-6 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">الإنتاج الزراعي</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          إدارة الحقول ودورات المحاصيل الفعلية الخاصة بالمؤسسة.
        </p>
      </header>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="font-bold">إضافة حقل</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={fieldCode} onChange={(e) => setFieldCode(e.target.value)} placeholder="رمز الحقل"
              className="min-h-11 rounded-lg border bg-background px-3" />
            <input value={fieldName} onChange={(e) => setFieldName(e.target.value)} placeholder="اسم الحقل"
              className="min-h-11 rounded-lg border bg-background px-3" />
            <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="المنطقة"
              className="min-h-11 rounded-lg border bg-background px-3" />
            <input type="number" min="0" step="0.001" value={area} onChange={(e) => setArea(e.target.value)}
              placeholder="المساحة بالهكتار" className="min-h-11 rounded-lg border bg-background px-3" />
            <select aria-label="نوع الري" value={irrigation} onChange={(e) => setIrrigation(e.target.value as typeof irrigation)} className="min-h-11 rounded-lg border bg-background px-3 sm:col-span-2"><option value="">اختر نوع الري</option><option value="PIVOT">محوري</option><option value="DRIP">تنقيط</option><option value="FLOOD">غمر</option><option value="OTHER">أخرى</option></select>
          </div>
          <button
            type="button"
            disabled={createField.isPending || !fieldCode.trim() || fieldName.trim().length < 2}
            onClick={() => createField.mutate({
              code: fieldCode.trim(),
              name: fieldName.trim(),
              region: region.trim() || undefined,
              areaHectares: area ? Number(area) : undefined,
              irrigationType: irrigation || undefined,
            })}
            className="min-h-11 rounded-lg bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
          >
            حفظ الحقل
          </button>
          {createField.isError ? <p className="text-sm text-red-700">{createField.error.message}</p> : null}
        </article>

        <article className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="font-bold">إضافة دورة محصول</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={cycleCode} onChange={(e) => setCycleCode(e.target.value)} placeholder="رمز الدورة"
              className="min-h-11 rounded-lg border bg-background px-3" />
            <select value={fieldId} onChange={(e) => setFieldId(e.target.value)}
              className="min-h-11 rounded-lg border bg-background px-3">
              <option value="">اختر الحقل</option>
              {(fields.data ?? []).map((row: any) => (
                <option key={row.id} value={row.id}>{row.name}</option>
              ))}
            </select>
            <input value={cropType} onChange={(e) => setCropType(e.target.value)} placeholder="نوع المحصول"
              className="min-h-11 rounded-lg border bg-background px-3" />
            <select aria-label="طريقة الزراعة" value={cultivationMode} onChange={(e) => setCultivationMode(e.target.value as typeof cultivationMode)} className="min-h-11 rounded-lg border bg-background px-3"><option value="SEASONAL">موسمية</option><option value="CONTINUOUS">مستمرة</option></select>
            <input type="date" value={plantedAt} onChange={(e) => setPlantedAt(e.target.value)}
              className="min-h-11 rounded-lg border bg-background px-3" />
            <input type="date" value={expectedHarvestAt} onChange={(e) => setExpectedHarvestAt(e.target.value)}
              className="min-h-11 rounded-lg border bg-background px-3" />
          </div>
          <button
            type="button"
            disabled={createCycle.isPending || !fieldId || !cycleCode.trim() || cropType.trim().length < 2 || cultivationMode.trim().length < 2}
            onClick={() => createCycle.mutate({
              code: cycleCode.trim(),
              fieldId: Number(fieldId),
              cropType: cropType.trim(),
              cultivationMode,
              plantedAt: plantedAt || undefined,
              expectedHarvestAt: expectedHarvestAt || undefined,
            })}
            className="min-h-11 rounded-lg bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
          >
            حفظ دورة المحصول
          </button>
          {createCycle.isError ? <p className="text-sm text-red-700">{createCycle.error.message}</p> : null}
        </article>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">الحقول</h2>
        {fields.isLoading ? <p>جارٍ تحميل الحقول…</p> : null}
        {!fields.isLoading && !fields.isError && (fields.data ?? []).length === 0 ? (
          <p className="rounded-xl border p-5 text-sm text-muted-foreground">لا توجد حقول مسجلة حتى الآن.</p>
        ) : null}
        <div className="grid gap-3 md:grid-cols-2">
          {(fields.data ?? []).map((row: any) => (
            <article key={row.id} className="rounded-xl border bg-card p-4">
              <h3 className="font-bold">{row.name}</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {row.field_code} · {row.region || "دون منطقة"} · {row.area_hectares ? String(row.area_hectares) + " هكتار" : "دون مساحة"}
              </p>
              <p className="mt-2 text-sm">دورات المحاصيل: {row.cycle_count ?? 0}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">دورات المحاصيل</h2>
        {cycles.isLoading ? <p>جارٍ تحميل الدورات…</p> : null}
        <div className="space-y-3">
          {(cycles.data ?? []).map((row: any) => (
            <article key={row.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold">{row.crop_type}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.cycle_code} · {row.field_name} · {row.cultivation_mode}
                  </p>
                </div>
                <span className="rounded-full border px-3 py-1 text-xs">{row.status}</span>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
