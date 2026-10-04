import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
const kinds = [
  "DVR",
  "NVR",
  "IP_CAMERA",
  "ANALOG_CAMERA",
  "SENSOR",
  "BARCODE_SCANNER",
  "COMPUTER",
  "PRINTER",
  "POS",
  "IOT",
  "GATE",
  "ACCESS_CONTROL",
] as const;
export default function Cameras() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const list = trpc.siteOperations.listDevices.useQuery({});
  const sites = trpc.siteOperations.listSites.useQuery();
  const access = trpc.modules.current.useQuery();
  const [siteId, setSiteId] = useState(
    new URLSearchParams(window.location.search).get("siteId") ?? ""
  );
  const [name, setName] = useState("");
  const [deviceType, setType] = useState<(typeof kinds)[number]>("DVR");
  const [model, setModel] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [channel, setChannel] = useState("");
  const [message, setMessage] = useState("");
  const create = trpc.siteOperations.registerDevice.useMutation({
    onSuccess: async () => {
      await utils.siteOperations.listDevices.invalidate();
      setName("");
      setMessage(
        "حُفظ الجهاز. الاتصال الفعلي غير متحقق حتى ربط الموصل المعتمد."
      );
    },
    onError: e => setMessage(e.message),
  });
  const archive = trpc.siteOperations.archiveDevice.useMutation({
    onSuccess: () => utils.siteOperations.listDevices.invalidate(),
    onError: e => setMessage(e.message),
  });
  const canEdit = access.data?.access.role === "admin";
  return (
    <main dir="rtl" className="mx-auto max-w-5xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">أجهزة الموقع والكاميرات</h1>
      <p>
        تسجيل الجهاز لا يعني اتصاله. حالة الاتصال تُعرض بعد تحقق الموصل من
        الجهاز والشبكة.
      </p>
      {!sites.isLoading && !sites.isError && (sites.data?.length ?? 0) === 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-black text-amber-950">أضف موقع المصنع قبل تسجيل الجهاز</h2>
          <p className="mt-2 text-sm text-amber-900">كل جهاز يجب أن يرتبط بموقع حقيقي داخل المؤسسة.</p>
          <button type="button" onClick={() => navigate("/locations/branches")} className="mt-4 rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white">فتح إعداد مواقع المصنع</button>
        </section>
      ) : null}
      {canEdit && (sites.data?.length ?? 0) > 0 && (
        <form
          className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2"
          onSubmit={e => {
            e.preventDefault();
            create.mutate({
              siteId: Number(siteId),
              name,
              deviceType,
              manufacturer,
              model,
              ...(channel ? { channel: Number(channel) } : {}),
              connectionMethod: "UNCONFIGURED",
            });
          }}
        >
          <label>
            الموقع
            <select
              required
              className="block w-full rounded border p-2"
              value={siteId}
              onChange={e => setSiteId(e.target.value)}
            >
              <option value="">اختر الموقع</option>
              {sites.data?.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            اسم الجهاز
            <input
              required
              minLength={2}
              maxLength={160}
              className="block w-full rounded border p-2"
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </label>
          <label>
            النوع
            <select
              className="block w-full rounded border p-2"
              value={deviceType}
              onChange={e => setType(e.target.value as typeof deviceType)}
            >
              {kinds.map(k => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            المصنّع
            <input
              maxLength={100}
              className="block w-full rounded border p-2"
              value={manufacturer}
              onChange={e => setManufacturer(e.target.value)}
            />
          </label>
          <label>
            الموديل
            <input
              maxLength={100}
              className="block w-full rounded border p-2"
              value={model}
              onChange={e => setModel(e.target.value)}
            />
          </label>
          <label>
            القناة — إن وجدت
            <input
              type="number"
              min="1"
              max="256"
              className="block w-full rounded border p-2"
              value={channel}
              onChange={e => setChannel(e.target.value)}
            />
          </label>
          <p>لا تُدخل كلمات مرور أو روابط بث تحتوي بيانات دخول هنا.</p>
          <button
            disabled={create.isPending || !siteId}
            className="rounded bg-blue-700 p-3 text-white"
          >
            تسجيل الجهاز
          </button>
        </form>
      )}
      {sites.isError && canEdit && <p role="alert">{sites.error.message}</p>}
      {list.isError && <p role="alert">{list.error.message}</p>}
      {message && <p role="status">{message}</p>}
      {list.isLoading ? (
        <p>جارٍ التحديث…</p>
      ) : list.data?.length === 0 && (sites.data?.length ?? 0) > 0 ? (
        <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <h2 className="font-black text-blue-950">لا يوجد جهاز مسجل بعد</h2>
          <p className="mt-2 text-sm text-blue-900">سجّل الجهاز من النموذج أعلاه، ثم أكمل موصل ONVIF/الشبكة من مركز الربط. التسجيل وحده لا يعني أن الجهاز Online.</p>
          <button type="button" onClick={() => navigate("/integrations")} className="mt-4 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white">فتح مركز الربط</button>
        </section>
      ) : null}
      {list.data?.map(d => (
        <article key={d.id} className="space-y-2 rounded-xl border p-4">
          <h2 className="font-bold">
            {d.name} · {d.siteName}
          </h2>
          <p>
            {d.deviceType} · {d.manufacturer ?? "غير مكتمل"} ·{" "}
            {d.model ?? "غير مكتمل"} · القناة: {d.channel ?? "غير مكتمل"}
          </p>
          <p>
            الحالة:{" "}
            {d.status === "UNKNOWN"
              ? "غير متحقق"
              : d.status === "STALE"
                ? "آخر اتصال قديم"
                : d.status}{" "}
            · آخر اتصال: {d.lastSeenAt ?? "غير متحقق"}
          </p>
          {(d.status === "UNKNOWN" || d.status === "STALE") && (
            <button type="button" onClick={() => navigate("/integrations")} className="rounded bg-blue-700 p-2 text-white">
              إكمال الربط والتحقق
            </button>
          )}
          {canEdit && (
            <button
              disabled={archive.isPending}
              className="rounded border p-2"
              onClick={() => {
                if (window.confirm("أرشفة الجهاز من السجل؟"))
                  archive.mutate({ id: d.id });
              }}
            >
              أرشفة الجهاز
            </button>
          )}
        </article>
      ))}
    </main>
  );
}
