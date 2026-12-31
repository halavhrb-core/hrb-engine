import { sql } from "drizzle-orm";
import { ENV } from "../_core/env";
import { microsoftAuthority, validateMicrosoftProviderConfig } from "../_core/microsoftOAuthPolicy";
import { getDb } from "../db";
import { ConnectionFailure, providerGet, type OwnerProvider } from "./ownerProvider";

const scopes = ["Mail.ReadBasic", "Files.Read"] as const;
const graph = "https://graph.microsoft.com/v1.0/me";
const invalid = () => new ConnectionFailure("invalid");

// Scope replies can include identity claims from Microsoft sign-in. Never
// accept write, application-wide, cross-drive or other delegated permissions.
function normalizeScopes(reply: string) {
  if (typeof reply !== "string") throw invalid();
  const found = new Set<string>();
  for (const raw of reply.trim().split(/\s+/)) {
    const name = raw.replace(/^https:\/\/graph\.microsoft\.com\//i, "").toLowerCase();
    if (["user.read", "offline_access", "openid", "email", "profile"].includes(name)) continue;
    const scope = scopes.find((s) => s.toLowerCase() === name);
    if (!scope) throw new ConnectionFailure("blocked");
    found.add(scope);
  }
  return [...found];
}

function clean(value: unknown, length = 240) {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, length)
        .replace(/[\uD800-\uDBFF]$/, "")
    : "";
}

function serviceUrl(scope: string) {
  if (scope === scopes[0]) return new URL(graph + "/messages");
  if (scope === scopes[1]) return new URL(graph + "/drive/root/children");
  throw new ConnectionFailure("blocked");
}

function itemId(item: unknown) {
  const id = (item as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !/^[a-zA-Z0-9+/_=!-]{1,2048}$/.test(id)) throw invalid();
  return id;
}

async function profile(token: string, scope: string) {
  const probe = serviceUrl(scope);
  const user = await providerGet(new URL(graph + "?$select=id,mail,userPrincipalName"), token);
  itemId(user);
  const email = user.mail || user.userPrincipalName;
  if (typeof email !== "string" || clean(email, 254) !== email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw invalid();

  // User.Read alone is not proof of mailbox or file access. Check the
  // requested collection without reading names, subjects or message content.
  probe.searchParams.set("$top", "1");
  probe.searchParams.set("$select", "id");
  const { value } = await providerGet(probe, token);
  if (!Array.isArray(value) || value.length > 1) throw invalid();
  if (value.length) itemId(value[0]);
  return email.toLowerCase();
}

// Do not pass on provider-supplied sharing credentials, redirects or arbitrary domains.
function fileLink(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return "";
    if (url.hostname === "onedrive.live.com") {
      const link = new URL("https://onedrive.live.com/");
      for (const name of ["id", "resid", "cid"]) {
        const param = url.searchParams.get(name);
        if (param && /^[\w!.-]+$/.test(param)) link.searchParams.set(name, param);
      }
      return link.searchParams.has("id") || link.searchParams.has("resid") ? link.href : "";
    }
    if (
      /^[a-z0-9-]+\.sharepoint\.com$/.test(url.hostname) &&
      /^\/(personal|sites|teams)\//i.test(url.pathname) &&
      !/\/_layouts\//i.test(url.pathname)
    ) {
      return url.origin + url.pathname;
    }
  } catch {
    /* A missing or malformed link does not prevent showing the file name. */
  }
  return "";
}

async function list(token: string, scope: string, query: string) {
  const mail = scope === scopes[0];
  const limit = mail ? 5 : 8;
  const url = serviceUrl(scope);
  const term = clean(query, 160);
  if (mail) {
    url.searchParams.set("$select", "id,subject,from,receivedDateTime");
    if (term) url.searchParams.set("$search", '"' + term.replace(/["\\]/g, " ") + '"');
    else url.searchParams.set("$orderby", "receivedDateTime desc");
  } else {
    if (term) {
      const literal = encodeURIComponent(term.replace(/'/g, "''")).replace(
        /['()]/g,
        (c) => "%" + c.charCodeAt(0).toString(16),
      );
      url.pathname = "/v1.0/me/drive/root/search(q='" + literal + "')";
    }
    url.searchParams.set("$select", "id,name,folder,webUrl");
  }
  url.searchParams.set("$top", String(limit));
  const { value } = await providerGet(url, token);
  if (!Array.isArray(value)) throw invalid();
  return value.slice(0, limit).map((item) => {
    const id = itemId(item);
    if (mail) {
      const title = clean(item.subject) || "رسالة بلا عنوان";
      const sender = clean(item.from?.emailAddress?.address);
      const detail = [sender, clean(item.receivedDateTime, 48)].filter(Boolean).join(" · ");
      return { id, title, detail, text: sender ? title + "\nالمرسل " + sender : title };
    }
    const title = clean(item.name) || "ملف بلا اسم";
    const link = fileLink(item.webUrl);
    return { id, title, detail: item.folder ? "مجلد" : "ملف", text: link ? title + "\n" + link : title };
  });
}

export async function ownerMicrosoft(): Promise<OwnerProvider | null> {
  const clientSecret = ENV.microsoftClientSecret.trim();
  if (process.env.HRB_APP_SCOPE !== "business" || !clientSecret) return null;
  const database = await getDb();
  if (!database) return null;
  // Reuse the registered directory, account policy and redirect. Login scopes
  // are configuration checks only and must not broaden this service grant.
  const result = await database.execute(sql`
    SELECT client_id, tenant_azure_id, redirect_uri, scopes, is_enabled,
      allow_personal_accounts, allow_org_accounts
    FROM oauth_providers
    WHERE tenant_id = ${ENV.defaultTenantId} AND provider = 'microsoft'
    LIMIT 1
  `);
  const row = result.rows[0];
  if (
    row?.is_enabled !== true ||
    typeof row.client_id !== "string" ||
    typeof row.tenant_azure_id !== "string" ||
    typeof row.scopes !== "string" ||
    typeof row.allow_org_accounts !== "boolean" ||
    typeof row.allow_personal_accounts !== "boolean" ||
    row.redirect_uri !== "https://hrb.it.com/api/auth/microsoft/callback"
  )
    return null;
  const config = {
    clientId: ENV.microsoftClientId || row.client_id,
    tenantAzureId: row.tenant_azure_id,
    redirectUri: row.redirect_uri,
    scopes: row.scopes,
    isEnabled: row.is_enabled,
    allowPersonalAccounts: row.allow_personal_accounts,
    allowOrgAccounts: row.allow_org_accounts,
  };
  if (validateMicrosoftProviderConfig(config, ENV.publicAppUrl, true).length) return null;
  const base = "https://login.microsoftonline.com/" + microsoftAuthority(config) + "/oauth2/v2.0/";
  return {
    id: "microsoft",
    clientId: config.clientId,
    clientSecret,
    authorizationEndpoint: base + "authorize",
    tokenEndpoint: base + "token",
    redirectUri: config.redirectUri,
    scopes,
    extraScopes: ["User.Read", "offline_access"],
    normalizeScopes,
    profile,
    list,
  };
}
