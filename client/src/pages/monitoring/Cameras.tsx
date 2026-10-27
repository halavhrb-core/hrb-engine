import { useState } from "react";
import { Link } from "react-router-dom";
import { Camera, Smartphone } from "lucide-react";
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
const protocols = ["UNCONFIGURED", "EDGE", "ONVIF", "RTSP", "ISAPI", "USB", "NETWORK"] as const;
const capabilities = ["LIVE_VIDEO", "RECORDING", "MOTION", "TEMPERATURE", "HUMIDITY", "WEIGHT", "ACCESS_EVENT", "BARCODE_SCAN"] as const;
export default function Cameras() {
  const utils = trpc.useUtils();
  const list = trpc.siteOperations.listDevices.useQuery({});
  const sites = trpc.siteOperations.listSites.useQuery();
  const siteMaps = trpc.siteOperations.siteMap.useQuery();
  const access = trpc.modules.current.useQuery();
  const canEdit = access.data?.access.role === "admin";
  const recordings = trpc.siteRecordingArchive.list.useQuery(
    {},
    { enabled: Boolean(canEdit) }
  );
  const [siteId, setSiteId] = useState(
    new URLSearchParams(window.location.search).get("siteId") ?? ""
  );
  const [name, setName] = useState("");
  const [deviceType, setType] = useState<(typeof kinds)[number]>("DVR");
  const [model, setModel] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [channel, setChannel] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [connectionMethod, setConnectionMethod] =
    useState<(typeof protocols)[number]>("UNCONFIGURED");
  const [declaredCapabilities, setDeclaredCapabilities] = useState<
    Array<(typeof capabilities)[number]>
  >([]);
  const [message, setMessage] = useState("");
  const [playbackUrl, setPlaybackUrl] = useState("");
  const create = trpc.siteOperations.registerDevice.useMutation({
    onSuccess: async () => {
      await utils.siteOperations.listDevices.invalidate();
      setName("");
      setZoneId("");
      setSupplierName("");
      setDeclaredCapabilities([]);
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
  const playback = trpc.siteRecordingArchive.playback.useMutation({
    onSuccess: data => {
      setPlaybackUrl(data.playbackUrl);
      setMessage(
        `رابط التشغيل مؤقت لمدة ${data.expiresInSeconds / 60} دقائق`
      );
    },
    onError: error => setMessage(error.message),
  });
  const removeRecording = trpc.siteRecordingArchive.remove.useMutation({
    onSuccess: async () => {
      setPlaybackUrl("");
      await utils.siteRecordingArchive.list.invalidate();
      setMessage("حُذف التسجيل من أرشيف HRB");
    },
    onError: error => setMessage(error.message),
  });
  const selectedZones =
    siteMaps.data
      ?.find(site => site.id === Number(siteId))
      ?.floors.flatMap(floor => floor.zones) ?? [];
  return (
    <main dir="rtl" className="mx-auto max-w-5xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">كاميرات وأجهزة أعمال المؤسسة</h1>
      <Link to="/monitoring/connect" className="inline-block rounded-xl bg-blue-700 p-3 font-bold text-white">ربط الموقع: إنشاء QR أو مسح دعوةح</Link>
      <p>
        تسجيل الجهاز لا يعني اتصاله. حالة الاتصال تُعرض بعد تحقق الموصل من
        الجهاز والشبكة.
      </p>
      {canEdit && (
        <section
          aria-label="تفويض الكاميرات والبث الحي"
          className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4"
        >
          <h2 className="flex items-center gap-2 font-bold">
            <Smartphone aria-hidden="true" className="h-5 w-5" />
            ربط مراقبة مواقع وأعمال المؤسسة
          </h2>
          <p className="text-sm leading-7">
            إدارة كاميرات المصنع والمحل والمستودع والفروع من حساب المؤسسة.
            المطلوب بث حي داخل HRB، مع التسجيل والحفظ والرجوع للتسجيلات
            بإدارة المؤسسة. هذه القدرات غير مفعلة حتى اكتمال الربط الفعلي.
          </p>
          {access.data?.enabledModules.includes("integrations") ? (
            <Link
              to="/integrations?connector=hik_connect"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 font-bold text-white sm:w-auto"
            >
              <Camera aria-hidden="true" className="h-5 w-5" />
              تفويض الكاميرات والبث الحي
            </Link>
          ) : (
            <p role="status" className="text-sm">
              يتطلب بدء طلب الربط إتاحة مركز التكاملات لمدير المؤسسة.
            </p>
          )}
          <Link
            to="/support?topic=cameras"
            className="inline-flex min-h-11 items-center rounded-xl border px-4 py-3 font-bold"
          >
            طلب دعم الكاميرات والتسجيلات
          </Link>
          <p className="text-xs leading-6">
            حالة البث في HRB: غير متحقق. تبقى كذلك حتى يُختبر الموصل الفعلي.
          </p>
        </section>
      )}
      {canEdit && (
        <section
          aria-label="أرشيف تسجيلات المواقع"
          className="space-y-3 rounded-xl border p-4"
        >
          <h2 className="font-bold">أرشيف تسجيلات المواقع</h2>
          <p className="text-sm">
            يعرض التسجيلات التي تحقق الخادم من نوعها وحجمها ولم تنته مدة
            الاحتفاظ بها. التشغيل يستخدم رابطًا قصير العمر ولا يكشف مفتاح
            التخزين.
          </p>
          {playbackUrl && (
            <video
              src={playbackUrl}
              controls
              playsInline
              className="aspect-video w-full rounded-xl bg-black"
            />
          )}
          {recordings.isLoading ? (
            <p role="status">جارٍ تحميل الأرشيف…</p>
          ) : recordings.data?.length ? (
            <ul className="space-y-2">
              {recordings.data.map(recording => (
                <li
                  key={recording.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                >
                  <span className="text-sm">
                    {Math.ceil(Number(recording.durationSeconds) / 60)} دقيقة ·{" "}
                    {(Number(recording.sizeBytes) / 1024 / 1024).toFixed(1)} MB
                    · ينتهي{" "}
                    {new Date(recording.retentionExpiresAt).toLocaleDateString(
                      "ar-SA"
                    )}
                  </span>
                  <span className="flex gap-2">
                    <button
                      type="button"
                      disabled={playback.isPending}
                      onClick={() =>
                        playback.mutate({ recordingId: String(recording.id) })
                      }
                      className="rounded-lg border px-3 py-2"
                    >
                      تشغيل
                    </button>
                    <button
                      type="button"
                      disabled={removeRecording.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            "حذف التسجيل نهائيًا من أرشيف HRB؟"
                          )
                        )
                          removeRecording.mutate({
                            recordingId: String(recording.id),
                          });
                      }}
                      className="rounded-lg border border-red-300 px-3 py-2 text-red-700"
                    >
                      حذف
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>لا توجد تسجيلات متاحة وغير منتهية.</p>
          )}
        </section>
      )}
      {canEdit && (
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
              ...(zoneId ? { zoneId } : {}),
              ...(supplierName ? { supplierName } : {}),
              capabilities: declaredCapabilities,
              connectionMethod,
            });
          }}
        >
          <label>
            الموقع
            <select
              required
              className="block w-full rounded border p-2"
              value={siteId}
              onChange={e => {
                setSiteId(e.target.value);
                setZoneId("");
              }}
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
            المنطقة — إن كانت موثقة في خريطة الموقع
            <select
              className="block w-full rounded border p-2"
              value={zoneId}
              onChange={e => setZoneId(e.target.value)}
            >
              <option value="">دون منطقة محددة</option>
              {selectedZones.map(zone => (
                <option key={zone.zoneId} value={zone.zoneId}>
                  {zone.nameAr} · الطابق {zone.floorNo}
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
            المورد — إن وجد
            <input
              maxLength={160}
              className="block w-full rounded border p-2"
              value={supplierName}
              onChange={e => setSupplierName(e.target.value)}
            />
          </label>
          <label>
            طريقة الاتصال المعلنة
            <select
              className="block w-full rounded border p-2"
              value={connectionMethod}
              onChange={e => setConnectionMethod(e.target.value as typeof connectionMethod)}
            >
              {protocols.map(protocol => (
                <option key={protocol}>{protocol}</option>
              ))}
            </select>
          </label>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="font-medium">القدرات المعلنة — لا تعني أنها مختبرة</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {capabilities.map(capability => (
                <label key={capability} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={declaredCapabilities.includes(capability)}
                    onChange={e =>
                      setDeclaredCapabilities(current =>
                        e.target.checked
                          ? [...current, capability]
                          : current.filter(item => item !== capability),
                      )
                    }
                  />
                  {capability}
                </label>
              ))}
            </div>
          </fieldset>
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
      ) : list.data?.length === 0 ? (
        <p>لا توجد بيانات حتى الآن</p>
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
            المنطقة: {d.zoneBindingStatus === "STALE"
              ? "ربط تاريخي — يحتاج إعادة ربط"
              : d.zoneName ?? "غير محددة"} · المورد: {d.supplierName ?? "غير مسجل"}
          </p>
          <p>
            البروتوكول المعلن: {d.connectionMethod} · التحقق:{" "}
            {d.protocolStatus === "VERIFIED" ? "متحقق" : d.protocolStatus === "FAILED" ? "فشل التحقق" : "غير متحقق"}
            {d.protocolVerifiedAt ? ` · ${new Date(d.protocolVerifiedAt).toLocaleString("ar-SA")}` : ""}
          </p>
          <p>
            القدرات: {d.capabilities.length ? d.capabilities.join("، ") : "غير مسجلة"} · المصدر:{" "}
            {d.capabilitiesVerified
              ? "فحص موصل متحقق"
              : d.capabilitySource === "PROBED"
                ? "فحص غير موثق"
                : "إقرار فقط"}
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

