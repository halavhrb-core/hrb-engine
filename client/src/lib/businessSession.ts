import { logoutPath } from "../../../shared/app-scopes.mjs";

type Account = {
  id: number;
  status: string;
  role: string;
  tenantId?: string | null;
  tenantRole?: string | null;
  isPlatformOwner?: boolean;
  isPlatformSupport?: boolean;
};

// In-memory comparison key only. Never persist an identity, profile or credential.
export function sessionIdentity(user: Account | null | undefined): string | null {
  if (!user || user.status !== "active" || !Number.isSafeInteger(user.id) || user.id <= 0) return null;
  return JSON.stringify([user.id, user.tenantId, user.role, user.tenantRole,
    user.isPlatformOwner === true, user.isPlatformSupport === true]);
}

export function removeLegacyProfile() {
  try { window.localStorage.removeItem("manus-runtime-user-info"); } catch { /* Disabled storage. */ }
}

export async function endBusinessSession() {
  const response = await fetch(logoutPath, {
    method: "POST",
    credentials: "include",
    redirect: "error",
    cache: "no-store",
    headers: { "X-HRB-Logout": "1" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok || (await response.json())?.success !== true) {
    throw new Error("تعذّر تأكيد تسجيل الخروج.");
  }
}

// Mask the mounted workspace while checking the cookie so switching tabs does
// not discard a draft. On a different result, destroy all previous-account state.
export function watchBusinessSession(
  identity: string,
  verify: () => Promise<{ isSuccess: boolean; data?: Account | null }>,
  reset: (path: "/" | "/login") => void,
) {
  let revision = 0;
  let pending = false;
  let timer: number | undefined;
  const mask = () => {
    document.body.hidden = true;
    document.body.inert = true;
  };
  const reveal = () => {
    document.body.hidden = false;
    document.body.inert = false;
  };
  const hide = () => {
    revision++;
    window.clearTimeout(timer);
    pending = false;
    mask();
  };
  const check = async () => {
    if (pending || document.hidden) return;
    pending = true;
    const attempt = ++revision;
    mask();
    timer = window.setTimeout(() => {
      if (attempt === revision) { revision++; reset("/login"); }
    }, 15_000);
    let next: string | null = null;
    try {
      const result = await verify();
      if (result.isSuccess) next = sessionIdentity(result.data);
    } catch { /* No verified session. */ }
    if (attempt !== revision) return;
    window.clearTimeout(timer);
    pending = false;
    if (next === identity) reveal();
    else reset(next ? "/" : "/login");
  };
  const visibility = () => document.hidden ? hide() : void check();
  const restore = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
  window.addEventListener("focus", check);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", restore);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    revision++;
    window.clearTimeout(timer);
    window.removeEventListener("focus", check);
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("pageshow", restore);
    document.removeEventListener("visibilitychange", visibility);
    reveal();
  };
}
