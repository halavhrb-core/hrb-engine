import { useEffect, useRef, useState, type FormEvent } from "react";

type Props = { smsAvailable?: boolean; whatsappAvailable?: boolean } & (
  | { mode: "login"; onLogin: (redirectTo: unknown) => void }
  | { mode: "link" });

function digits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, char => String(char.charCodeAt(0) & 15));
}

export function normalizeMobile(value: string) {
  const compact = digits(value).replace(/[\s()-]/g, "");
  const match = /^(?:0|\+966|00966|966)?(5\d{8})$/.exec(compact);
  return match ? "+966" + match[1] : null;
}

export function normalizeSmsCode(value: string) {
  const code = digits(value.trim());
  return /^\d{4,8}$/.test(code) ? code : null;
}

// The DB enforces a shared minute between requests. Keep only a deadline in
// this page's memory across form remounts. Never retain a phone, code or ID.
const retryWindowMs = 60_000;
let nextPhoneRequestAt = 0;

export function phoneRetrySeconds(deadline: number, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

function usePhoneRetry() {
  const [deadline, setDeadline] = useState(() => nextPhoneRequestAt);
  const [seconds, setSeconds] = useState(() => phoneRetrySeconds(deadline));
  useEffect(() => {
    if (!deadline) return;
    function tick() {
      const remaining = phoneRetrySeconds(deadline);
      setSeconds(remaining);
      if (!remaining) setDeadline(0);
    }
    const timer = window.setInterval(tick, 1000);
    window.addEventListener("focus", tick);
    tick();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [deadline]);
  function begin() {
    nextPhoneRequestAt = Date.now() + retryWindowMs;
    setDeadline(nextPhoneRequestAt);
    setSeconds(phoneRetrySeconds(nextPhoneRequestAt));
  }
  return { seconds, begin };
}

const inputStyle = "mt-1 w-full rounded-xl border bg-background px-3 py-2.5 text-base focus:ring-2 focus:ring-primary/40 disabled:opacity-60";

export function PhoneLogin(props: Props) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState("");
  const [pending, setPending] = useState(false);
  const [linked, setLinked] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const linking = props.mode === "link";
  const retry = usePhoneRetry();
  const [choice, setChoice] = useState<"sms" | "whatsapp" | null>(null);
  const sms = props.smsAvailable !== false;
  const whatsapp = props.whatsappAvailable === true;
  const channel = choice ?? (sms ? "sms" : "whatsapp");
  const available = channel === "whatsapp" ? whatsapp : sms;

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (request.current || linked || !available || (!challenge && retry.seconds > 0)) return;
    const mobile = normalizeMobile(phone);
    if (!mobile) return setError("أدخل رقم جوال سعودي يبدأ بـ 05 أو ‎+9665.");
    const pin = normalizeSmsCode(code);
    if (challenge && !pin) return setError("أدخل رمز التحقق المكوّن من 4 إلى 8 أرقام.");

    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 20_000);
    setPending(true);
    setError("");
    const requestUrl = linking ? "/api/auth/phone/link/request" : "/api/auth/phone/request";
    const verifyUrl = linking ? "/api/auth/phone/link/verify" : "/api/auth/phone/verify";
    try {
      const response = await fetch(challenge ? verifyUrl : requestUrl, {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(challenge ? { phone: mobile, challenge, code: pin, channel } : { phone: mobile, channel }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (request.current !== controller) return;
      if (response.status === 403 && data?.error === "ORIGIN_DENIED") {
        setChallenge("");
        setError("تعذّر تأكيد عنوان المنصة. افتح الرابط الرسمي للمنصة مباشرةً في المتصفح، ثم أعد المحاولة.");
      } else if (linking && response.status === 403) {
        setChallenge("");
        setError("لربط الجوال، سجّل الدخول من جديد ثم ارجع إلى الإعدادات خلال عشر دقائق.");
      } else if (response.status === 429) {
        if (!challenge) retry.begin();
        setError("محاولات كثيرة. انتظر قليلًا قبل المحاولة مجددًا.");
      } else if (!response.ok) {
        setError(challenge ? "تعذّر التحقق. راجع الرمز أو اطلب رمزًا جديدًا." : "تعذّر طلب الرمز. حاول لاحقًا.");
      } else if (!challenge && typeof data?.challenge === "string" && data.challenge.length > 0) {
        retry.begin();
        setChoice(channel);
        setChallenge(data.challenge);
      } else if (challenge && data?.success === true) {
        if (props.mode === "login") props.onLogin(data.redirectTo);
        else {
          setLinked(true);
          setPhone("");
          setChallenge("");
        }
      } else {
        setError("لم يكتمل الطلب. حاول مجددًا.");
      }
    } catch {
      if (request.current === controller) setError("تعذّر الاتصال. حاول مجددًا.");
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setPending(false);
        setCode("");
      }
    }
  }

  const cooldown = retry.seconds > 0 && (
    <p className="text-sm tabular-nums text-muted-foreground" role="timer">
      يمكنك طلب رمز جديد بعد {retry.seconds} ثانية.
    </p>
  );
  if (linked) return (
    <div className="space-y-2">
      <p role="status">تم التحقق من رقم الجوال وربطه بحسابك.</p>
      {cooldown}
    </div>
  );
  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending} dir="rtl">
      <p className="text-sm leading-6 text-muted-foreground">
        {linking
          ? "اربط رقمك لتسجيل الدخول برمز تحقق. يتطلب الربط تسجيل الدخول خلال آخر عشر دقائق."
          : "للأعضاء العاديين فقط. استخدم الرقم الذي ربطته في الإعدادات. لإنشاء حساب أو دخول المالك والمدير، اختر طريقة أخرى."}
      </p>
      {whatsapp && sms && (
        <fieldset className="flex gap-4" disabled={pending || !!challenge}>
          <legend className="mb-2 text-sm">كيف يصلك الرمز؟</legend>
          <label><input type="radio" name="delivery" checked={channel === "sms"}
            onChange={() => { setChoice("sms"); setError(""); }} /> رسالة نصية</label>
          <label><input type="radio" name="delivery" checked={channel === "whatsapp"}
            onChange={() => { setChoice("whatsapp"); setError(""); }} /> واتساب</label>
        </fieldset>
      )}
      <label className="block text-sm font-medium">
        رقم الجوال
        <input className={inputStyle} type="tel" dir="ltr" autoComplete="tel"
          value={phone} maxLength={24} disabled={pending || Boolean(challenge)}
          onChange={event => { setPhone(event.target.value); setError(""); }} />
      </label>
      {challenge && (
        <div>
          <p className="mb-2 text-sm text-muted-foreground" role="status">
            {linking ? "أدخل الرمز الذي يصلك على جوالك." : "إذا كان الرقم مرتبطًا بحساب مؤهل فسيصلك رمز التحقق."}
          </p>
          <label className="block text-sm font-medium">
            رمز التحقق
            <input className={inputStyle} type="text" dir="ltr" inputMode="numeric" autoComplete="one-time-code"
              value={code} disabled={pending} onChange={event => { setCode(event.target.value); setError(""); }} />
          </label>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {cooldown}
      <button type="submit" disabled={pending || !available || (!challenge && retry.seconds > 0)} className="min-h-11 w-full rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60">
        {pending ? "جارٍ التحقق…" : !challenge ? (channel === "whatsapp" ? "إرسال رمز عبر واتساب" : "إرسال رمز برسالة نصية") : linking ? "تأكيد ربط الرقم" : "تحقق وادخل"}
      </button>
      {challenge && (
        <button type="button" className="min-h-11 w-full text-sm text-primary disabled:opacity-60" disabled={pending || retry.seconds > 0}
          onClick={() => { setChallenge(""); setCode(""); setError(""); }}>
          تعديل الرقم أو طلب رمز جديد
        </button>
      )}
    </form>
  );
}

export function PhoneLinkSettings() {
  const [configured, setConfigured] = useState({ sms: false, whatsapp: false });
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth/methods", {
      credentials: "same-origin", cache: "no-store", signal: controller.signal,
    }).then(response => response.ok ? response.json() : null).then(data => {
      if (!controller.signal.aborted) setConfigured({ sms: data?.phoneOtp?.configured === true, whatsapp: data?.whatsappOtp?.configured === true });
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  if (!configured.sms && !configured.whatsapp) return null;
  return (
    <details className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <summary className="cursor-pointer font-bold">ربط رقم الجوال لتسجيل الدخول</summary>
      <div className="mt-3 max-w-md"><PhoneLogin mode="link" smsAvailable={configured.sms} whatsappAvailable={configured.whatsapp} /></div>
    </details>
  );
}
