import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

export default function Branches() {
  const nav = useNavigate();
  const utils = trpc.useUtils();
  const sites = trpc.siteOperations.listSites.useQuery();
  const access = trpc.modules.current.useQuery();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [type, setType] = useState<
    "factory" | "warehouse" | "store" | "office" | "branch"
  >("factory");
  const [area, setArea] = useState("");
  const [floors, setFloors] = useState("");
  const [position, setPosition] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [message, setMessage] = useState("");
  const save = trpc.siteOperations.saveSite.useMutation({
    onSuccess: async () => {
      await utils.siteOperations.listSites.invalidate();
      setName("");
      setCode("");
      setMessage("حُفظ الموقع. الخطوة التالية: مسح المنشأة.");
    },
    onError: e => setMessage(e.message),
  });
  const canEdit = access.data?.access.role === "admin";
  return (
    <main dir="rtl" className="mx-auto max-w-5xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">مواقع المؤسسة</h1>
      <p>سجّل كل مصنع أو مستودع أو فرع، ثم ابدأ المسح واربط أجهزته.</p>
      {sites.isError && (
        <p role="alert" className="text-red-700">
          {sites.error.message}
        </p>
      )}
      {canEdit && (
        <form
          className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2"
          onSubmit={e => {
            e.preventDefault();
            save.mutate({
              code,
              name,
              address,
              profile: {
                type,
                ...(position ?? {}),
                ...(area ? { areaM2: Number(area) } : {}),
                ...(floors ? { floors: Number(floors) } : {}),
              },
            });
          }}
        >
          <label>
            اسم الموقع
            <input
              required
              minLength={2}
              maxLength={100}
              className="block w-full rounded border p-2"
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </label>
          <label>
            رمز الموقع
            <input
              required
              maxLength={32}
              className="block w-full rounded border p-2"
              value={code}
              onChange={e => setCode(e.target.value)}
            />
          </label>
          <label>
            نوع الموقع
            <select
              className="block w-full rounded border p-2"
              value={type}
              onChange={e => setType(e.target.value as typeof type)}
            >
              <option value="factory">مصنع</option>
              <option value="warehouse">مستودع</option>
              <option value="store">محل</option>
              <option value="office">مكتب</option>
              <option value="branch">فرع</option>
            </select>
          </label>
          <label>
            العنوان
            <input
              maxLength={1000}
              className="block w-full rounded border p-2"
              value={address}
              onChange={e => setAddress(e.target.value)}
            />
          </label>
          <label>
            المساحة بالمتر المربع — اختيارية
            <input
              type="number"
              min="0.01"
              step="any"
              className="block w-full rounded border p-2"
              value={area}
              onChange={e => setArea(e.target.value)}
            />
          </label>
          <label>
            عدد الأدوار — اختياري
            <input
              type="number"
              min="1"
              max="200"
              className="block w-full rounded border p-2"
              value={floors}
              onChange={e => setFloors(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="rounded border p-3"
            onClick={() => {
              if (!navigator.geolocation) {
                setMessage("تحديد الموقع غير مدعوم");
                return;
              }
              navigator.geolocation.getCurrentPosition(
                p => {
                  setPosition({
                    latitude: p.coords.latitude,
                    longitude: p.coords.longitude,
                  });
                  setMessage(
                    "تم تحديد الإحداثيات؛ راجع أنها للموقع المطلوب قبل الحفظ."
                  );
                },
                () => setMessage("تعذر تحديد الموقع؛ يمكنك إدخال العنوان."),
                { timeout: 15000 }
              );
            }}
          >
            {position ? "تحديث موقع GPS" : "تحديد GPS بإذنك"}
          </button>
          <button
            disabled={save.isPending}
            className="rounded bg-blue-700 p-3 text-white"
          >
            حفظ الموقع
          </button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
      {sites.isLoading ? (
        <p>جارٍ قراءة المواقع…</p>
      ) : sites.data?.length === 0 ? (
        <p>لا توجد بيانات حتى الآن</p>
      ) : null}
      {sites.data?.map(s => (
        <article key={s.id} className="space-y-3 rounded-xl border p-4">
          <h2 className="text-xl font-bold">{s.name}</h2>
          <p>{s.address || "العنوان: غير مكتمل"}</p>
          <p>
            المساحة: {s.profile.areaM2 ?? "غير مكتمل"} · الأدوار:{" "}
            {s.profile.floors ?? "غير مكتمل"}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              className="rounded bg-blue-700 p-3 text-white"
              onClick={() => nav("/smart-capture?siteId=" + s.id)}
            >
              الخطوة التالية: مسح الموقع
            </button>
            <button
              className="rounded border p-3"
              onClick={() => nav("/monitoring/cameras?siteId=" + s.id)}
            >
              الأجهزة والكاميرات
            </button>
            <button
              className="rounded border p-3"
              onClick={() => nav("/locations/warehouses")}
            >
              المستودعات والمخزون
            </button>
          </div>
        </article>
      ))}
    </main>
  );
}
