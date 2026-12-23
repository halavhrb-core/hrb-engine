/** Microsoft OAuth/OIDC owner configuration. Secrets stay in server environment variables. */
import { TRPCError } from "@trpc/server";
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { openProcedure, platformOwnerProcedure, router } from "../_core/trpc";
import { ENV } from "../_core/env";
import {
  canonicalMicrosoftRedirectUri,
  microsoftAuthority,
  microsoftOAuthReadinessMessage,
  MICROSOFT_DEFAULT_SCOPES,
  type MicrosoftProviderConfig,
  validateMicrosoftProviderConfig,
} from "../_core/microsoftOAuthPolicy";
import { probeMicrosoftCredential } from "../_core/microsoftCredentialProbe";
import { getDb } from "../db";

type ProviderRow = {
  id: number;
  client_id: string;
  tenant_azure_id: string;
  redirect_uri: string;
  scopes: string;
  is_enabled: boolean;
  allow_personal_accounts: boolean;
  allow_org_accounts: boolean;
};

async function requireDb() {
  const database = await getDb();
  if (!database)
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "PostgreSQL is unavailable",
    });
  return database;
}
async function rows<T>(statement: SQL): Promise<T[]> {
  const database = await requireDb();
  const result = await database.execute(statement);
  return result.rows as T[];
}
async function getProvider(): Promise<ProviderRow | null> {
  const [provider] = await rows<ProviderRow>(sql`
    SELECT id, client_id, tenant_azure_id, redirect_uri, scopes, is_enabled,
      allow_personal_accounts, allow_org_accounts
    FROM oauth_providers
    WHERE tenant_id = ${ENV.defaultTenantId} AND provider = 'microsoft'
    LIMIT 1
  `);
  return provider ?? null;
}
function asPolicyConfig(provider: ProviderRow): MicrosoftProviderConfig {
  return {
    // Keep readiness/start behavior aligned with the HRB705 runtime injection.
    // The policy layer validates the effective value before OAuth is enabled.
    clientId: ENV.microsoftClientId || provider.client_id,
    tenantAzureId: provider.tenant_azure_id,
    redirectUri: provider.redirect_uri,
    scopes: provider.scopes,
    isEnabled: provider.is_enabled,
    allowPersonalAccounts: provider.allow_personal_accounts,
    allowOrgAccounts: provider.allow_org_accounts,
  };
}
async function audit(
  actorOpenId: string,
  action: string,
  outcome: "success" | "failure",
  ipAddress: string | null,
  metadata: Record<string, unknown> = {},
) {
  const database = await requireDb();
  await database.execute(sql`
    INSERT INTO identity_audit_events (tenant_id, actor_open_id, action, outcome, ip_address, metadata)
    VALUES (${ENV.defaultTenantId}, ${actorOpenId}, ${action}, ${outcome}, ${ipAddress}, ${JSON.stringify(metadata)}::jsonb)
  `);
}
const accountTypesSchema = z
  .object({
    allow_personal_accounts: z.boolean(),
    allow_org_accounts: z.boolean(),
  })
  .refine(
    (value) => value.allow_personal_accounts || value.allow_org_accounts,
    {
      message: "At least one Microsoft account type must be enabled",
    },
  );

export const msOAuthRouter = router({
  getConfig: platformOwnerProcedure.query(async () => {
    const provider = await getProvider();
    if (!provider) return null;
    return {
      ...provider,
      client_id: `${provider.client_id.slice(0, 8)}****${provider.client_id.slice(-4)}`,
      authority: microsoftAuthority(asPolicyConfig(provider)),
    };
  }),

  saveConfig: platformOwnerProcedure
    .input(
      z
        .object({
          client_id: z.string().uuid(),
          tenant_azure_id: z.string().uuid(),
          redirect_uri: z.string().url(),
          scopes: z.string().default(MICROSOFT_DEFAULT_SCOPES),
          allow_personal_accounts: z.boolean().default(true),
          allow_org_accounts: z.boolean().default(true),
        })
        .refine(
          (value) => value.allow_personal_accounts || value.allow_org_accounts,
          { message: "At least one Microsoft account type must be enabled" },
        ),
    )
    .mutation(async ({ input, ctx }) => {
      const canonicalRedirect = canonicalMicrosoftRedirectUri(ENV.publicAppUrl);
      if (input.redirect_uri !== canonicalRedirect)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Microsoft redirect URI must be ${canonicalRedirect}`,
        });
      const blockers = validateMicrosoftProviderConfig(
        {
          clientId: input.client_id,
          tenantAzureId: input.tenant_azure_id,
          redirectUri: input.redirect_uri,
          scopes: input.scopes,
          isEnabled: false,
          allowPersonalAccounts: input.allow_personal_accounts,
          allowOrgAccounts: input.allow_org_accounts,
        },
        ENV.publicAppUrl,
        true,
      );
      if (blockers.length)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: blockers.join(","),
        });

      const database = await requireDb();
      await database.execute(sql`
        INSERT INTO oauth_providers
          (tenant_id, provider, client_id, tenant_azure_id, redirect_uri, scopes, allow_personal_accounts, allow_org_accounts, updated_at)
        VALUES (${ENV.defaultTenantId}, 'microsoft', ${input.client_id}, ${input.tenant_azure_id}, ${input.redirect_uri}, ${input.scopes},
          ${input.allow_personal_accounts}, ${input.allow_org_accounts}, now())
        ON CONFLICT (tenant_id, provider) DO UPDATE SET
          client_id = EXCLUDED.client_id, tenant_azure_id = EXCLUDED.tenant_azure_id,
          redirect_uri = EXCLUDED.redirect_uri, scopes = EXCLUDED.scopes,
          allow_personal_accounts = EXCLUDED.allow_personal_accounts, allow_org_accounts = EXCLUDED.allow_org_accounts, updated_at = now()
      `);
      const saved = await getProvider();
      if (
        !saved ||
        saved.client_id !== input.client_id ||
        saved.redirect_uri !== input.redirect_uri
      )
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Microsoft configuration was not persisted",
        });
      await audit(
        ctx.user.openId,
        "microsoft_config_saved",
        "success",
        ctx.req.ip ?? null,
        { authority: microsoftAuthority(asPolicyConfig(saved)) },
      );
      return {
        success: true,
        persisted: true,
        authority: microsoftAuthority(asPolicyConfig(saved)),
      };
    }),

  setAccountTypes: platformOwnerProcedure
    .input(accountTypesSchema)
    .mutation(async ({ input, ctx }) => {
      const provider = await getProvider();
      if (!provider)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Microsoft configuration is missing",
        });
      const database = await requireDb();
      await database.execute(sql`
      UPDATE oauth_providers SET allow_personal_accounts = ${input.allow_personal_accounts}, allow_org_accounts = ${input.allow_org_accounts}, updated_at = now()
      WHERE tenant_id = ${ENV.defaultTenantId} AND provider = 'microsoft'
    `);
      const saved = await getProvider();
      if (!saved)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Microsoft configuration disappeared",
        });
      await audit(
        ctx.user.openId,
        "microsoft_account_types_saved",
        "success",
        ctx.req.ip ?? null,
        { authority: microsoftAuthority(asPolicyConfig(saved)) },
      );
      return {
        success: true,
        authority: microsoftAuthority(asPolicyConfig(saved)),
      };
    }),

  toggleEnabled: platformOwnerProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const provider = await getProvider();
      if (!provider)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Microsoft configuration is missing",
        });
      if (input.enabled) {
        const blockers = validateMicrosoftProviderConfig(
          asPolicyConfig(provider),
          ENV.publicAppUrl,
          Boolean(ENV.microsoftClientSecret),
        );
        if (blockers.length) {
          await audit(
            ctx.user.openId,
            "microsoft_enabled",
            "failure",
            ctx.req.ip ?? null,
            { blockers },
          );
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: blockers.join(","),
          });
        }
      }
      const database = await requireDb();
      const result = await database.execute(sql`
      UPDATE oauth_providers SET is_enabled = ${input.enabled}, updated_at = now()
      WHERE tenant_id = ${ENV.defaultTenantId} AND provider = 'microsoft' RETURNING is_enabled
    `);
      if (result.rows.length !== 1)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Microsoft enable state was not persisted",
        });
      await audit(
        ctx.user.openId,
        input.enabled ? "microsoft_enabled" : "microsoft_disabled",
        "success",
        ctx.req.ip ?? null,
      );
      return { success: true, persisted: true, enabled: input.enabled };
    }),

  /**
   * Readiness signal for the login screen.
   *
   * Declared on `openProcedure` deliberately: the only caller that needs this
   * answer is a visitor who has no session yet. Behind an authenticated
   * procedure it returned UNAUTHORIZED to exactly that visitor, which made
   * signing in impossible.
   *
   * The response separates three genuinely different states so the sign-in page
   * can tell the operator the truth instead of a generic failure:
   *   - store unreachable        -> reason "provider_store_unavailable"
   *   - configuration incomplete -> reason "configuration_incomplete"
   *   - deliberately turned off  -> reason "provider_disabled"
   *
   * Blocker codes are non-sensitive validation identifiers produced by the
   * policy validator. No client identifier, tenant identifier, or secret value
   * is ever returned here.
   */
  getLoginUrl: openProcedure.query(async () => {
    const unavailable = (
      reason: string,
      message: string,
      blockers: string[] = [],
    ) => ({
      url: null as string | null,
      accountMode: null as "organization" | "personal" | "both" | null,
      enabled: false,
      reason,
      message,
      blockers,
    });

    let provider: ProviderRow | null;
    try {
      provider = await getProvider();
    } catch {
      return unavailable(
        "provider_store_unavailable",
        "لا يمكن التحقق من إعداد تسجيل الدخول حالياً لأن مخزن الإعدادات غير متاح.",
      );
    }

    if (!provider) {
      return unavailable(
        "configuration_incomplete",
        "تسجيل الدخول عبر Microsoft لم يُعد بعد لهذا المستأجر.",
        ["MISSING_CONFIGURATION"],
      );
    }

    const blockers = validateMicrosoftProviderConfig(
      asPolicyConfig(provider),
      ENV.publicAppUrl,
      Boolean(ENV.microsoftClientSecret),
    );

    if (blockers.length) {
      // The policy validator's own wording is preserved when it has something
      // specific to say, so operators keep the actionable detail.
      return unavailable(
        "configuration_incomplete",
        microsoftOAuthReadinessMessage(blockers) ??
          "إعداد تسجيل الدخول عبر Microsoft غير مكتمل، ولذلك أُوقف الدخول حتى استكماله.",
        blockers,
      );
    }

    if (!provider.is_enabled) {
      return unavailable(
        "provider_disabled",
        "إعداد تسجيل الدخول عبر Microsoft مكتمل لكنه معطّل حالياً بقرار إداري.",
      );
    }

    return {
      url: "/api/auth/oauth/microsoft" as string | null,
      accountMode: provider.allow_personal_accounts
        ? (provider.allow_org_accounts !== false ? "both" : "personal")
        : "organization",
      enabled: true,
      reason: "ready",
      message: null as string | null,
      blockers: [] as string[],
    };
  }),

  /**
   * Verifies the stored client id against the server-held client secret by
   * asking Microsoft directly, with no user interaction.
   *
   * This exists because a bad secret previously surfaced only as an opaque 401
   * during a real user's sign-in. Administrators can now establish the exact
   * cause before anyone attempts to log in. The secret is never returned, and
   * every attempt is written to the identity audit trail.
   */
  verifyCredential: platformOwnerProcedure.mutation(async ({ ctx }) => {
    const provider = await getProvider();
    if (!provider) {
      return {
        credentialValid: false,
        code: "MISSING_CONFIGURATION" as const,
        providerError: null,
        aadstsCode: null,
        httpStatus: null,
        message:
          "لا يوجد إعداد مزود محفوظ لهذا المستأجر، ولا يوجد ما يمكن التحقق منه.",
        remediation:
          "احفظ إعداد Microsoft (Client ID وTenant ID) أولاً، ثم أعد التحقق.",
      };
    }

    const result = await probeMicrosoftCredential(
      provider.client_id,
      ENV.microsoftClientSecret,
      provider.tenant_azure_id,
    );

    await audit(
      ctx.user.openId,
      "microsoft_credential_verified",
      result.credentialValid ? "success" : "failure",
      ctx.req.ip ?? null,
      {
        code: result.code,
        aadstsCode: result.aadstsCode,
        httpStatus: result.httpStatus,
      },
    );

    return result;
  }),

  /**
   * Administrative diagnostic view. Reports presence of each required element
   * without ever returning the element itself, and exposes the exact canonical
   * redirect URI the operator must register in Microsoft Entra.
   */
  status: platformOwnerProcedure.query(async () => {
    const canonicalRedirect = canonicalMicrosoftRedirectUri(ENV.publicAppUrl);
    const provider = await getProvider();

    if (!provider) {
      return {
        configured: false,
        enabled: false,
        ready: false,
        reason: "configuration_incomplete",
        blockers: ["MISSING_CONFIGURATION"],
        has_client_id: false,
        has_tenant_id: false,
        has_client_secret: Boolean(ENV.microsoftClientSecret),
        allow_personal_accounts: false,
        allow_org_accounts: false,
        authority: null,
        canonical_redirect_uri: canonicalRedirect,
        redirect_uri_matches: false,
        owner_link_allowlist_count: ENV.ownerMicrosoftEmails.length,
      };
    }

    const policy = asPolicyConfig(provider);
    const blockers = validateMicrosoftProviderConfig(
      policy,
      ENV.publicAppUrl,
      Boolean(ENV.microsoftClientSecret),
    );
    const ready = provider.is_enabled && blockers.length === 0;
    const reason = blockers.length
      ? "configuration_incomplete"
      : provider.is_enabled
        ? "ready"
        : "provider_disabled";

    return {
      configured: true,
      enabled: provider.is_enabled,
      ready,
      reason,
      blockers,
      // Reports what is actually stored rather than asserting presence, so an
      // empty client id is visible instead of being masked as configured.
      has_client_id: Boolean(policy.clientId),
      has_tenant_id: true,
      has_client_secret: Boolean(ENV.microsoftClientSecret),
      allow_personal_accounts: provider.allow_personal_accounts,
      allow_org_accounts: provider.allow_org_accounts,
      authority: microsoftAuthority(policy),
      canonical_redirect_uri: canonicalRedirect,
      redirect_uri_matches: provider.redirect_uri === canonicalRedirect,
      owner_link_allowlist_count: ENV.ownerMicrosoftEmails.length,
    };
  }),
});
