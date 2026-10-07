import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import type { IntegrationCatalogEntry } from "@shared/integration-catalog";

export default function CustomerConnectionSetup({
  entry,
  catalogOnly = false,
  onClose,
}: {
  entry: IntegrationCatalogEntry;
  catalogOnly?: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const setup = trpc.integrations.getSetup.useQuery(
    { integrationId: entry.id },
    { enabled: !catalogOnly, retry: 1 }
  );
  const save = trpc.integrations.saveSetup.useMutation({
    onSuccess: () => {
      void setup.refetch();
      void utils.integrations.connectionCenter.invalidate();
    },
  });
  const credential = trpc.integrations.saveCredential.useMutation({
    onSuccess: () => {
      setAccessToken("");
      setAuthorizationToken("");
      void setup.refetch();
      void utils.integrations.connectionCenter.invalidate();
    },
  });
  const verify = trpc.integrations.verifyConnection.useMutation({
    onSuccess: () => {
      void setup.refetch();
      void utils.integrations.connectionCenter.invalidate();
    },
  });
  const [sourceAlias, setSourceAlias] = useState("");
  const [productVersion, setVersion] = useState("");
  const [purpose, setPurpose] = useState<
    "READ_ONLY" | "NOTIFICATIONS" | "CONTENT_REVIEW"
  >("READ_ONLY");
  const [accessToken, setAccessToken] = useState("");
  const [authorizationToken, setAuthorizationToken] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [graphVersion, setGraphVersion] = useState("");
  const isHikConnect = entry.id === "hik_connect";
  const tokenSupported = ["telegram", "salla", "zid", "whatsapp"].includes(
    entry.id
  );
  const credentialId = entry.id as "telegram" | "salla" | "zid" | "whatsapp";
  useEffect(() => {
    if (setup.data?.setup) {
      setSourceAlias(setup.data.setup.sourceAlias);
      setVersion(setup.data.setup.productVersion);
      setPurpose(setup.data.setup.purpose);
    }
  }, [setup.data]);
  const followup = entry.workspacePath
    ? {
        path: entry.workspacePath,
        label: entry.workspaceLabelAr ?? "فتح مساحة العمل المرتبطة",
      }
    : null;
  return (
    <section
      className="space-y-4 rounded-2xl border border-blue-200 bg-white p-5"
      aria-label={"إعداد ربط " + entry.nameAr}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">إعداد ربط {entry.nameAr}</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border px-3 py-2"
        >
          إغلاق الإعداد
        </button>
      </div>
      <p className="text-sm leading-7 text-slate-600">{entry.prerequisiteAr}</p>
      {isHikConnect ? (
        <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50 p-4">
          <h3 className="font-bold">الربط من الهاتف</h3>
          <ol className="list-inside list-decimal space-y-2 text-sm leading-7">
            <li>افتح Hik-Connect وتأكد من الجهاز الذي يعرض بث مؤسستك.</li>
            <li>
              أدخل اسم الجهاز كما يظهر في التطبيق، والموديل إن توفر، ثم احفظ طلب
              الربط.
            </li>
            <li>
              استكمل تفويض الجهاز عبر التكامل الرسمي أو إعداد الجسر الآمن
              للمسجل.
            </li>
            <li>
              بعد تجهيز الموصل، اختبر ظهور البث الحي داخل HRB قبل اعتماد
              الاتصال.
            </li>
          </ol>
          <p className="text-sm font-semibold">
            البث داخل HRB غير متحقق؛ هذه الشاشة تحفظ طلب الربط، ولا تنقل بث
            تطبيق الهاتف تلقائيًا.
          </p>
          <p className="text-xs leading-6">
            لا تُدخل كلمة مرور Hik-Connect أو رمز التحقق أو QR في هذه الحقول.
          </p>
          <a
            href="https://tpp.hikvision.com/products/HC-Integration"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-bold text-blue-700"
          >
            متطلبات تكامل Hik-Connect الرسمية
          </a>
        </div>
      ) : (
        <ol className="list-inside list-decimal space-y-2 text-sm leading-6">
          <li>حدد المصدر والغرض من الربط.</li>
          <li>
            {tokenSupported
              ? "أكمل التفويض الآمن ثم افحص الهوية لدى المزود."
              : "استكمل إعداد المزود والموصل المعتمد."}
          </li>
          <li>اختبر استقبال نتيجة فعلية قبل اعتبار المزامنة جاهزة.</li>
        </ol>
      )}
      {catalogOnly ? (
        <div className="rounded-xl bg-blue-50 p-4 text-sm leading-7">
          هذا كتالوج مالك المنصة. يضبط العميل حساباته من مركز الربط داخل مؤسسته؛
          لا تُنشأ جلسة عميل من هذه الشاشة.
          <Link
            to="/admin/tenants"
            className="mt-2 block font-bold text-blue-700"
          >
            مراجعة إعداد المؤسسات
          </Link>
        </div>
      ) : (
        <>
          {setup.isError && (
            <p role="alert" className="text-red-700">
              تعذر قراءة إعداد الربط.
            </p>
          )}
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={e => {
              e.preventDefault();
              save.mutate({
                integrationId: entry.id,
                sourceAlias,
                productVersion,
                purpose,
              });
            }}
          >
            <label className="text-sm font-semibold">
              {isHikConnect ? "اسم الجهاز في Hik-Connect" : "اسم تعريفي للمصدر"}
              <input
                required
                minLength={2}
                maxLength={100}
                value={sourceAlias}
                onChange={e => setSourceAlias(e.target.value)}
                className="mt-1 block w-full rounded-xl border p-3"
                placeholder={
                  isHikConnect
                    ? "مثال: عمل"
                    : "اسم المتجر أو البرنامج دون أسرار"
                }
              />
            </label>
            <label className="text-sm font-semibold">
              {isHikConnect
                ? "موديل المسجل — اختياري"
                : "إصدار البرنامج — اختياري"}
              <input
                maxLength={60}
                value={productVersion}
                onChange={e => setVersion(e.target.value)}
                className="mt-1 block w-full rounded-xl border p-3"
              />
            </label>
            <label className="text-sm font-semibold">
              الغرض
              <select
                value={purpose}
                onChange={e => setPurpose(e.target.value as typeof purpose)}
                className="mt-1 block w-full rounded-xl border p-3"
              >
                <option value="READ_ONLY">قراءة ومراجعة البيانات</option>
                {!isHikConnect && (
                  <option value="NOTIFICATIONS">إشعارات المؤسسة</option>
                )}
                {!isHikConnect && (
                  <option value="CONTENT_REVIEW">مراجعة المحتوى</option>
                )}
              </select>
            </label>
            <button
              disabled={save.isPending || setup.isLoading || setup.isError}
              className="self-end rounded-xl bg-blue-700 p-3 font-bold text-white disabled:opacity-50"
            >
              {save.isPending
                ? "جارٍ الحفظ…"
                : isHikConnect
                  ? "حفظ طلب ربط الكاميرات"
                  : "حفظ إعداد المصدر"}
            </button>
          </form>
          {save.isSuccess && (
            <p role="status" className="text-blue-700">
              {isHikConnect
                ? "حُفظ طلب ربط الكاميرات للمؤسسة على الخادم. البث داخل HRB غير متحقق حتى تجهيز الموصل واختباره."
                : "حُفظ الإعداد على الخادم. اتصال المزود ومزامنته يحتاجان تحققًا مستقلًا."}
            </p>
          )}
          {save.isError && (
            <p role="alert" className="text-red-700">
              {save.error.message}
            </p>
          )}
          {tokenSupported ? (
            <form
              className="space-y-3 rounded-xl bg-slate-50 p-4"
              onSubmit={e => {
                e.preventDefault();
                credential.mutate({
                  integrationId: credentialId,
                  accessToken,
                  ...(entry.id === "zid" ? { authorizationToken } : {}),
                  ...(entry.id === "whatsapp"
                    ? { phoneNumberId, graphVersion }
                    : {}),
                });
              }}
            >
              <h3 className="font-bold">التفويض الآمن والتحقق</h3>
              <p className="text-xs leading-6 text-slate-600">
                يحفظ الخادم التفويض مشفرًا بعد نجاح فحص الهوية. هذا الفحص لا
                يرسل رسائل ولا يستورد طلبات أو قيودًا. التفويض يحتاج تفعيل
                معالجة المؤسسة قبل الاتصال الخارجي.
              </p>
              <label className="block text-sm">
                {entry.id === "telegram"
                  ? "رمز البوت"
                  : entry.id === "zid"
                    ? "رمز المتجر X-Manager-Token"
                    : entry.id === "whatsapp"
                      ? "رمز تفويض واتساب"
                      : "رمز تفويض سلة"}
                <input
                  type="password"
                  autoComplete="off"
                  required
                  minLength={16}
                  maxLength={2048}
                  value={accessToken}
                  onChange={e => setAccessToken(e.target.value)}
                  className="mt-1 block w-full rounded-xl border p-3"
                  dir="ltr"
                />
              </label>
              {entry.id === "whatsapp" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm">
                    معرف رقم واتساب في Meta
                    <input
                      required
                      value={phoneNumberId}
                      onChange={e => setPhoneNumberId(e.target.value)}
                      pattern="[0-9]{5,30}"
                      className="mt-1 block w-full rounded-xl border p-3"
                      dir="ltr"
                    />
                  </label>
                  <label className="block text-sm">
                    إصدار الواجهة في حساب Meta
                    <input
                      required
                      value={graphVersion}
                      onChange={e => setGraphVersion(e.target.value)}
                      placeholder="vXX.X"
                      className="mt-1 block w-full rounded-xl border p-3"
                      dir="ltr"
                    />
                  </label>
                </div>
              )}
              {entry.id === "zid" && (
                <label className="block text-sm">
                  رمز التطبيق Authorization
                  <input
                    type="password"
                    autoComplete="off"
                    required
                    minLength={16}
                    maxLength={2048}
                    value={authorizationToken}
                    onChange={e => setAuthorizationToken(e.target.value)}
                    className="mt-1 block w-full rounded-xl border p-3"
                    dir="ltr"
                  />
                </label>
              )}
              <div className="flex flex-wrap gap-3">
                <button
                  disabled={credential.isPending || verify.isPending}
                  className="rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-50"
                >
                  {credential.isPending
                    ? "جارٍ التحقق…"
                    : "التحقق وحفظ التفويض"}
                </button>
                <button
                  type="button"
                  disabled={verify.isPending || credential.isPending}
                  onClick={() => verify.mutate({ integrationId: credentialId })}
                  className="rounded-xl border px-4 py-3"
                >
                  {verify.isPending
                    ? "جارٍ الفحص…"
                    : "إعادة فحص التفويض المحفوظ"}
                </button>
              </div>
              {(credential.error || verify.error) && (
                <p role="alert" className="text-red-700">
                  {credential.error?.message ?? verify.error?.message}
                </p>
              )}
              {(credential.isSuccess || verify.data?.verified) && (
                <p role="status" className="text-blue-700">
                  نجح فحص التفويض. المزامنة والإرسال لم يُختبرا بعد.
                </p>
              )}
              {verify.data && !verify.data.verified && (
                <p role="alert" className="text-red-700">
                  تعذر التحقق: {verify.data.code}
                </p>
              )}
              <p className="text-xs text-slate-600">
                آخر فحص:{" "}
                {setup.data?.checkedAt
                  ? new Date(setup.data.checkedAt).toLocaleString("ar-SA")
                  : "لم يُنفذ"}
              </p>
            </form>
          ) : (
            <p className="rounded-xl bg-amber-50 p-4 text-sm leading-7">
              مسار الإعداد متاح. يلزم استكمال موصل المزود واختبار النتيجة؛ حفظ
              الطلب لا يشغل النشر أو الإرسال أو المزامنة.
            </p>
          )}
          {followup && (
            <Link
              to={followup.path}
              className="block rounded-xl border border-blue-200 p-3 font-bold text-blue-700"
            >
              {followup.label}
            </Link>
          )}
          <Link
            to="/activation"
            className="block text-sm font-semibold text-blue-700"
          >
            مراجعة متطلبات تفعيل المؤسسة
          </Link>
        </>
      )}
    </section>
  );
}
