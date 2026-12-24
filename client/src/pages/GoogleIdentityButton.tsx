import { useEffect, useRef, useState } from "react";
import { individualProfile, publicAuthError } from "@/lib/authEntry";
import type { Profession } from "@shared/individualAccount";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";

type GoogleId = {
  initialize(options: {
    client_id: string;
    nonce: string;
    auto_select: false;
    ux_mode: "popup";
    callback: (response: { credential?: string }) => void;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, string>): void;
};

let script: Promise<GoogleId> | undefined;
function loadGoogleId() {
  if (!script) {
    script = new Promise<GoogleId>((resolve, reject) => {
      const tag = document.createElement("script");
      const fail = () => {
        window.clearTimeout(timeout);
        tag.remove();
        script = undefined;
        reject(new Error("Google sign-in unavailable"));
      };
      const timeout = window.setTimeout(fail, 15_000);
      tag.src = "https://accounts.google.com/gsi/client";
      tag.async = true;
      tag.onerror = fail;
      tag.onload = () => {
        window.clearTimeout(timeout);
        const id = (window as Window & { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;
        if (typeof id?.initialize === "function" && typeof id.renderButton === "function") resolve(id);
        else fail();
      };
      document.head.appendChild(tag);
    });
  }
  return script;
}

async function postGoogle(path: "challenge" | "credential", payload: object, signal: AbortSignal) {
  const response = await fetch(`/api/auth/google/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-HRB-Google": "1" },
    credentials: "same-origin",
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    body: JSON.stringify(payload),
    signal,
  });
  const body = await response.json();
  return { ok: response.ok, body };
}

function message(code: unknown) {
  switch (code) {
    case "account_not_provisioned":
    case "individual_terms_required": return publicAuthError(code);
    case "account_disabled": return "هذا الحساب موقوف. تواصل مع الدعم.";
    case "profession_required": return "اختر مهنتك ثم أعد المحاولة.";
    case "account_already_exists": return "لديك حساب بالفعل. اختر «تسجيل دخول» للمتابعة.";
    case "business_name_required": return "تحقق من اسم المنشأة ثم أعد المحاولة.";
    case "invalid_google_credential": return "تعذّر التحقق من جلسة Google. ابدأ المحاولة من جديد.";
    default: return "تعذّر إكمال التحقق عبر Google. حاول مجددًا.";
  }
}

type Props = {
  intent: "login" | "signup";
  businessName?: string;
  profession?: Profession;
  termsAccepted?: boolean;
  onPending?: (pending: boolean) => void;
  onSuccess: (redirectTo: string) => void;
};

export default function GoogleIdentityButton({ intent, businessName, profession, termsAccepted, onPending, onSuccess }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const currentName = useRef(businessName);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "verifying">("loading");
  const [error, setError] = useState("");

  // A signup challenge is scoped to the intent. The name can change as the
  // user types without reloading Google's iframe or issuing another nonce.
  useEffect(() => { currentName.current = businessName; }, [businessName]);

  useEffect(() => {
    if (intent === "signup" && !termsAccepted) return;
    const profile = profession === undefined ? null : individualProfile(profession);
    if (intent === "signup" && profession !== undefined && !profile) {
      setError(message("profession_required"));
      return;
    }
    const target = mount.current!;
    const controller = new AbortController();
    const { signal } = controller;
    let submitting = false;
    let timer: number;
    setStatus("loading");
    setError("");

    function fail(reason: string) {
      if (signal.aborted) return;
      controller.abort();
      window.clearTimeout(timer);
      target.replaceChildren();
      onPending?.(false);
      setError(reason);
    }

    async function complete({ credential }: { credential?: string }) {
      if (signal.aborted || submitting) return;
      if (!credential) return fail(message("invalid_google_credential"));
      submitting = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fail(message(null)), 25_000);
      setStatus("verifying");
      onPending?.(true);
      try {
        const { ok, body } = await postGoogle("credential", {
          intent, credential,
          ...(intent === "signup" ? {
            ...(profile ?? {
              businessName: currentName.current?.trim(),
              termsVersion: TRIAL_TERMS_VERSION,
            }),
            termsAccepted: true,
          } : {}),
        }, signal);
        if (signal.aborted) return;
        if (!ok) return fail(message(body?.error));
        const path = body?.redirectTo;
        if (typeof path !== "string" || !/^\/(?![\/\\])/.test(path) ||
            new URL(path, window.location.origin).origin !== window.location.origin) {
          return fail(message(null));
        }
        window.clearTimeout(timer);
        onSuccess(path);
      } catch {
        fail(message(null));
      }
    }

    async function start() {
      const unavailable = "تعذّر تحميل زر Google. افتح مَدار في متصفح الجهاز ثم أعد المحاولة.";
      timer = window.setTimeout(() => fail(unavailable), 18_000);
      try {
        const [google, { ok, body }] = await Promise.all([
          loadGoogleId(),
          postGoogle("challenge", { intent }, signal),
        ]);
        if (signal.aborted) return;
        if (!ok || !body?.clientId || !body.nonce || !Number.isFinite(body.expiresIn) || body.expiresIn <= 0) {
          return fail(unavailable);
        }
        google.initialize({
          client_id: body.clientId, nonce: body.nonce, auto_select: false,
          ux_mode: "popup", callback: complete,
        });
        google.renderButton(target, {
          type: "standard", size: "large", locale: "ar",
          text: intent === "signup" ? "signup_with" : "signin_with",
        });
        window.clearTimeout(timer);
        timer = window.setTimeout(() => fail("انتهت مهلة التحقق عبر Google."), body.expiresIn * 1000);
        setStatus("ready");
      } catch {
        fail(unavailable);
      }
    }

    function restored(event: PageTransitionEvent) {
      if (event.persisted) {
        onPending?.(false);
        setAttempt(value => value + 1);
      }
    }
    window.addEventListener("pageshow", restored);
    void start();
    return () => {
      window.removeEventListener("pageshow", restored);
      controller.abort();
      window.clearTimeout(timer);
      target.replaceChildren();
    };
  }, [attempt, intent, profession, termsAccepted, onPending, onSuccess]);

  return (
    <div className="grid min-h-11 justify-items-center gap-1 text-center text-sm">
      <div ref={mount} hidden={status === "verifying" || !!error} />
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" className="min-h-11 font-semibold text-primary" onClick={() => setAttempt(value => value + 1)}>
            إعادة المحاولة عبر Google
          </button>
        </>
      ) : status !== "ready" && (
        <p role="status">{status === "loading" ? "جارٍ تحميل Google…" : "جارٍ التحقق من الحساب…"}</p>
      )}
    </div>
  );
}
