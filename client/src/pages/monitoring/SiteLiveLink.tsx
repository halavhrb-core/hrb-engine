import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SiteInvitationQr from "@/components/SiteInvitationQr";
import SiteQrIntake from "@/components/SiteQrIntake";
import { trpc } from "@/lib/trpc";
import SiteLiveSession from "@/components/SiteLiveSession";
import type { SiteSourceKind } from "@shared/site-live";
import {
  readSiteLiveInvitation,
  clearSiteLiveInvitation,
  browserInviteStorage,
} from "@/lib/siteLiveInvite";
export default function SiteLiveLink() {
  const [params] = useSearchParams();
  const id = params.get("id") ?? "";
  const [invitation] = useState(() =>
    readSiteLiveInvitation(id, window.location.hash, browserInviteStorage())
  );
  const [publisherToken, setPublisherToken] = useState<string>(),
    [view, setView] = useState("");
  const [siteId, setSiteId] = useState(params.get("siteId") ?? ""),
    [name, setName] = useState("بث الموقع");
  const [source, setSource] = useState<SiteSourceKind>("BROWSER_CAMERA"),
    [allowRecording, setRecording] = useState(false);
  const [url, setUrl] = useState(""),
    [email, setEmail] = useState(""),
    [phone, setPhone] = useState(""),
    [message, setMessage] = useState("");
  const sites = trpc.siteOperations.listSites.useQuery(undefined, {
    enabled: !invitation,
  });
  const caps = trpc.siteLive.capabilities.useQuery();
  const list = trpc.siteLive.list.useQuery(
    {},
    { enabled: !invitation, refetchInterval: 3000 }
  );
  const preview = trpc.siteLive.preview.useMutation();
  useEffect(() => {
    if (id && invitation)
      void preview.mutateAsync({ id, token: invitation }).catch(() => {});
  }, [id, invitation]);
  const create = trpc.siteLive.create.useMutation();
  const claim = trpc.siteLive.claim.useMutation({
    onSuccess: r => {
      setPublisherToken(r.publisherToken);
      clearSiteLiveInvitation(id, browserInviteStorage());
      history.replaceState(null, "", window.location.pathname + "?id=" + id);
    },
    onError: e => setMessage(e.message),
  });
  const revoke = trpc.siteLive.revoke.useMutation({
    onSuccess: () => list.refetch(),
    onError: e => setMessage(e.message),
  });
  const request = useRef<{ id: string; payload: string } | null>(null);
  const inFlight = useRef(false);
  const [creating, setCreating] = useState(false);
  const make = async () => {
    if (inFlight.current || url) return;
    inFlight.current = true;
    setCreating(true);
    setMessage("");
    try {
      const payload = { siteId: Number(siteId), name, source, allowRecording };
      const signature = JSON.stringify(payload);
      if (!request.current || request.current.payload !== signature)
        request.current = { id: crypto.randomUUID(), payload: signature };
      const r = await create.mutateAsync({
        ...payload,
        requestId: request.current.id,
      });
      const link =
        window.location.origin +
        "/monitoring/connect?id=" +
        r.id +
        "#invite=" +
        r.token;
      setUrl(link);
      if (r.deduplicated)
        setMessage("استُعيدت الدعوة السابقة دون إنشاء اتصال مكرر");
      setView(r.id);
      await list.refetch();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذر إنشاء الدعوة");
    } finally {
      inFlight.current = false;
      setCreating(false);
    }
  };
  if (publisherToken)
    return (
      <main dir="rtl" className="mx-auto max-w-4xl p-4">
        <SiteLiveSession id={id} publisherToken={publisherToken} />
      </main>
    );
  if (invitation)
    return (
      <main dir="rtl" className="mx-auto max-w-2xl space-y-4 p-4">
        <h1 className="text-2xl font-bold">قبول ربط الموقع</h1>
        {preview.isPending ? (
          <p>جارٍ التحقق من الدعوة…</p>
        ) : preview.isError ? (
          <p role="alert">
            الدعوة منتهية أو تخص حساب مؤسسة أخرى. ادخل بحساب المؤسسة التي أصدرت
            الدعوة.
          </p>
        ) : (
          preview.data && (
            <>
              <p>
                {preview.data.name} · {preview.data.siteName}
              </p>
              <p>
                {preview.data.source === "BROWSER_CAMERA"
                  ? "سيُطلب إذن كاميرا هذا الهاتف لبثها إلى الموقع داخل HRB."
                  : "سيُطلب اختيار شاشة أو نافذة في المتصفح لمشاركتها."}
              </p>
              <p>
                {preview.data.allowRecording
                  ? "صاحب الدعوة يسمح للمشاهد بتسجيل الجلسة وحفظها على جهازه."
                  : "المشاهدة دون زر تسجيل في HRB."}{" "}
                يمكن إيقاف البث في أي وقت.
              </p>
              <button
                type="button"
                disabled={claim.isPending}
                onClick={() =>
                  claim.mutate({ id, token: invitation, consent: true })
                }
                className="rounded-xl bg-blue-700 p-4 text-white"
              >
                أوافق على الربط
              </button>
            </>
          )
        )}
        {message && <p role="alert">{message}</p>}
      </main>
    );
  return (
    <main dir="rtl" className="mx-auto max-w-5xl space-y-5 p-4">
      <h1 className="text-2xl font-bold">ربط الموقع الحي</h1>
      <p>
        اختر الموقع والمصدر، ثم افتح الدعوة من الهاتف أو المتصفح باستخدام حساب
        المؤسسة.
      </p>
      <SiteQrIntake />
      <a
        href="#create-live-invite"
        className="inline-block rounded-xl border p-3"
      >
        إنشاء دعوة HRB لبث الهاتف
      </a>
      <form
        id="create-live-invite"
        className="grid gap-3 rounded-xl border p-4"
        onSubmit={e => {
          e.preventDefault();
          void make();
        }}
      >
        <label>
          الموقع
          <select
            aria-label="الموقع"
            required
            value={siteId}
            onChange={e => setSiteId(e.target.value)}
            className="block w-full rounded border p-3"
          >
            <option value="">اختر الموقع</option>
            {sites.data?.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {sites.isError && (
          <p role="alert">
            تعذر تحميل المواقع. تحقق من صلاحية المواقع في حسابك.
          </p>
        )}
        <label>
          اسم الاتصال
          <input
            required
            minLength={2}
            maxLength={160}
            value={name}
            onChange={e => setName(e.target.value)}
            className="block w-full rounded border p-3"
          />
        </label>
        <label>
          مصدر البث
          <select
            value={source}
            onChange={e => setSource(e.target.value as SiteSourceKind)}
            className="block w-full rounded border p-3"
          >
            <option value="BROWSER_CAMERA">كاميرا الهاتف أو المتصفح</option>
            <option value="BROWSER_SCREEN">شاشة المتصفح الداعم للمشاركة</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={allowRecording}
            onChange={e => setRecording(e.target.checked)}
          />{" "}
          السماح للمشاهد بتسجيل الجلسة وحفظها على جهازه
        </label>
        <button
          type="submit"
          disabled={creating || create.isPending || !siteId || Boolean(url)}
          className="rounded-xl bg-blue-700 p-3 text-white disabled:opacity-50"
        >
          {url
            ? "الدعوة جاهزة أدناه"
            : creating
              ? "إنشاء الدعوة…"
              : "إنشاء دعوة وQR"}
        </button>
        {(url || request.current) && (
          <button
            type="button"
            disabled={creating}
            className="rounded-xl border p-3"
            onClick={() => {
              if (
                window.confirm(
                  "إنشاء دعوة مستقلة؟ الدعوة السابقة لا تُلغى تلقائيًا. استخدم إلغاء التفويض لإيقافها."
                )
              ) {
                request.current = null;
                setUrl("");
                setView("");
                setMessage("");
              }
            }}
          >
            طلب دعوة جديدة بشكل صريح
          </button>
        )}
        <p className="text-sm">
          الدعوة تُستخدم مرة واحدة خلال 15 دقيقة. تنتهي جلسة التفويض خلال 8
          ساعات أو عند إيقافها.
        </p>
      </form>
      {message && <p role="alert">{message}</p>}
      {url && (
        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="font-bold">افتح الدعوة على جهاز المصدر</h2>
          <SiteInvitationQr url={url} />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded border p-3"
              onClick={() =>
                void navigator.clipboard
                  .writeText(url)
                  .then(() => setMessage("نُسخ رابط الدعوة"))
                  .catch(() => setMessage("تعذر النسخ؛ استخدم رابط فتح الدعوة"))
              }
            >
              نسخ الرابط
            </button>
            {typeof navigator.share === "function" && (
              <button
                type="button"
                className="rounded border p-3"
                onClick={() =>
                  void navigator
                    .share({ title: "دعوة ربط موقع HRB", url })
                    .catch(() => {})
                }
              >
                مشاركة من الهاتف
              </button>
            )}
            <a
              className="rounded border p-3"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              فتح الدعوة
            </a>
          </div>
          <label className="block">
            البريد الإلكتروني
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="block rounded border p-2"
            />
          </label>
          <a
            className="inline-block rounded border p-3"
            href={
              "mailto:" +
              encodeURIComponent(email) +
              "?subject=" +
              encodeURIComponent("دعوة ربط موقع HRB") +
              "&body=" +
              encodeURIComponent(url)
            }
          >
            فتح البريد لإرسال الدعوة
          </a>
          <label className="block">
            رقم الجوال مع رمز الدولة
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value.replace(/[^+0-9]/g, ""))}
              className="block rounded border p-2"
            />
          </label>
          <a
            className="inline-block rounded border p-3"
            href={
              "sms:" +
              encodeURIComponent(phone) +
              "?&body=" +
              encodeURIComponent(url)
            }
          >
            فتح الرسائل لإرسال الدعوة
          </a>
          <p className="text-sm">
            راجع المستلم وأرسل من تطبيقك. لا يُعد فتح تطبيق البريد أو الرسائل
            تأكيدًا لوصول الدعوة.
          </p>
        </section>
      )}
      {caps.data && !caps.data.relayConfigured && (
        <p className="rounded border border-amber-300 p-3">
          الاتصال بين شبكات مختلفة يحتاج خدمة ترحيل للبث؛ تهيئتها لم تُثبت بعد.
        </p>
      )}
      <section className="space-y-2">
        <h2 className="font-bold">اتصالات الموقع</h2>
        {list.isError && <p role="alert">تعذر تحميل الاتصالات</p>}
        {list.data?.map(s => (
          <div
            key={s.id}
            className="flex flex-wrap items-center gap-3 rounded border p-3"
          >
            <span>
              {s.name} ·{" "}
              {new Date(s.expiresAt).getTime() <= Date.now()
                ? "منتهية"
                : s.status === "ACTIVE"
                  ? "مفوّضة"
                  : s.status === "INVITED"
                    ? "بانتظار القبول"
                    : "متوقفة"}
            </span>
            <button
              type="button"
              onClick={() => setView(s.id)}
              className="rounded border p-2"
            >
              فتح
            </button>
            <button
              type="button"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate({ id: s.id })}
              className="rounded border p-2"
            >
              إلغاء التفويض
            </button>
          </div>
        ))}
      </section>
      {view && <SiteLiveSession key={view} id={view} />}
      <section className="space-y-2 rounded-xl border p-4">
        <h2 className="font-bold">كاميرات ومسجلات الشركات</h2>
        <p>
          تحتاج كاميرات المصنع موصل الشركة أو بوابة المسجل. بث كاميرا الهاتف لا
          يمنح الوصول إلى كاميرات تطبيق آخر.
        </p>
        {caps.data?.sources
          .filter(s => !s.available)
          .map(s => (
            <p key={s.id}>
              {s.label}: {s.requirements}
            </p>
          ))}
        <Link className="inline-block rounded border p-3" to="/integrations">
          إعداد التكاملات
        </Link>
        <Link
          className="inline-block rounded border p-3"
          to={siteId ? "/smart-capture?siteId=" + siteId : "/smart-capture"}
        >
          تجهيز الموقع وتحديد مناطقه
        </Link>
        <p>{caps.data?.assessment.recommendation}</p>
        <p>
          تحليل البث بالذكاء الاصطناعي والتحكم في المسجل غير مفعّلين في جلسة
          المتصفح هذه.
        </p>
      </section>
    </main>
  );
}
