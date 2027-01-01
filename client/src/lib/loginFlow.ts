import { resolveMarketingReturnTarget } from "./marketingEntry";

type EntryMode = "login" | "signup" | "forgot";
type AccountType = "individual" | "business";

// Keep an intended workspace across account choices, including opening a link
// in a new tab. Never carry provider errors, credentials or consent into it.
export function loginEntryPath(mode: EntryMode, account: AccountType, search: string, origin: string) {
  const query = new URLSearchParams();
  if (mode !== "login") query.set("mode", mode);
  if (mode === "signup" && account === "individual") query.set("accountType", account);
  const requested = new URLSearchParams(search).get("next");
  const next = requested && resolveMarketingReturnTarget("/dashboard", requested, origin);
  if (next && (next !== "/dashboard" || requested === "/dashboard") && !next.startsWith("//")) query.set("next", next);
  const suffix = query.toString();
  return suffix ? "/login?" + suffix : "/login";
}

// Password and phone only sign in existing members. Neither can authorize
// signup or email recovery. One available method is enough to leave loading.
export function waitForLoginOptions(
  mode: EntryMode,
  options: { checking: boolean; password: boolean; phone: boolean; email: boolean; google: boolean; microsoft: boolean },
) {
  if (!options.checking || options.email) return false;
  if (mode === "forgot") return true;
  if (options.google || options.microsoft) return false;
  return mode === "signup" || !(options.password || options.phone);
}
