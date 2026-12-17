import { getFabricServices, selectFabricPath } from "../integrations/integrationFabric";
import { pathSelectionSchema } from "../../shared/integration-fabric";
import { TRPCError } from "@trpc/server";
import { encryptSecret, decryptSecret } from "../_core/secretCrypto";
import { credentialSchema, setupIntegrationId, setupSchema, templateSchema, TEMPLATE_STEPS, type CustomerTemplate } from "../../shared/connection-setup";
import { probeCustomerCredential } from "../integrations/customerCredentialProbe";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { sql, type SQL } from "drizzle-orm";
import { protectedProcedure, enterpriseProcedure, admittedEnterpriseProcedure, platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { resolveTenantId } from "../_core/tenant";
import { getIntegrationCatalogEntry, INTEGRATION_CATALOG } from "../../shared/integration-catalog";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { getOperationalReadiness, projectOperationalReadiness } from "../integrations/operationalReadiness";
import {
  SOCIAL_ADAPTER_IDS,
  canCommitSocialCredential,
  decideSocialConnectionStart,
  finalizeCredentialVerification,
  getSocialAdapter,
} from "../../shared/social-adapters";
import {
  connectorGatewaySyntheticInputSchema,
  evaluateSyntheticConnectorGateway,
} from "../integrations/connectorGatewayAdmission";

type IntegrationRow = {
  id: number;
  tenant_id: string;
  name: string;
  integration_type: string;
  status: string;
  last_checked_at: Date | string | null;
  last_check_result: string | null;
  is_enabled: boolean;
  created_at: Date | string;
  updated_at: Date | string;
};
type ApiKeyListRow = {
  id: number;
  name: string;
  key_prefix: string;
  key_hint: string | null;
  scopes: string[];
  rate_limit: number;
  last_used_at: Date | string | null;
  expires_at: Date | string | null;
  is_active: boolean;
  created_at: Date | string;
};

async function q<T = Record<string, unknown>>(statement: SQL): Promise<T[]> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const result = await db.execute(statement);
  return result.rows as T[];
}
async function exec(statement: SQL): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  await db.execute(statement);
}
async function audit(tenantId: string, actorId: string, action: string, entityId: string, value?: unknown) {
  await exec(sql`INSERT INTO audit_trail
    (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (${tenantId}, ${actorId}, ${action}, 'integration', ${entityId}, ${value ? JSON.stringify(value) : null}::jsonb)`);
}

// A tenant manager may cancel a requested service, but can never label a provider
// ACTIVE manually.  ACTIVE must be produced by the server-held verification path.
const ownerRequestedConnectionStatus = z.enum(["DISABLED", "NOT_CONFIGURED"]);

function rejectCameraSetupSave(integrationId: string) {
  if (integrationId === "hik_connect") throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message: "الكاميرات تتطلب تفويضًا مباشرًا عبر التكامل الرسمي. حفظ طلب أو إعداد كاميرات داخل HRB غير مسموح.",
  });
}


function requireIntegrationManager(user: { id: number; role: string }) {
  const isTenantAdmin = user.role === "admin";
  const isPlatformOwner = isPlatformOwnerIdentity({ id: user.id, role: user.role });
  if (!isTenantAdmin && !isPlatformOwner) throw new Error("يتطلب إجراء التكامل مدير المؤسسة");
}

export const integrationsRouter = router({
  serviceCenter: enterpriseProcedure("integrations", "integrations").query(({ctx}) => getFabricServices(ctx.user)),
  selectServicePath: enterpriseProcedure("integrations", "integrations").input(pathSelectionSchema).mutation(({ctx,input}) => { requireIntegrationManager(ctx.user); return selectFabricPath(ctx.user,input); }),
  /**
   * Evaluates a caller-supplied provider manifest without contacting or enabling
   * the provider. Tenant identity and live admission are server-owned fields.
   */
  evaluateSyntheticConnector: admittedEnterpriseProcedure("integrations", "integrations")
    .input(connectorGatewaySyntheticInputSchema)
    .query(({ ctx, input }) => {
      requireIntegrationManager(ctx.user);
      resolveTenantId(ctx.user);
      return evaluateSyntheticConnectorGateway(input);
    }),
  /** Non-secret integration catalogue and this tenant's persisted connection state. */
  catalog: platformOwnerProcedure.query(() => ({ catalog: INTEGRATION_CATALOG })),

  connectionCenter: enterpriseProcedure("integrations", "integrations").query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    // Never return config: even an encrypted or future server-only setting must
    // not become a hidden client-side secret by way of the connection center.
    const rows = await q<IntegrationRow>(sql`SELECT id,tenant_id,name,integration_type,status,last_checked_at,last_check_result,is_enabled,created_at,updated_at FROM integration_registry WHERE tenant_id = ${tenantId} ORDER BY name`);
    return {
      catalog: INTEGRATION_CATALOG,
      connections: rows,
      operationalReadiness: [
        projectOperationalReadiness(getOperationalReadiness("gps")),
        projectOperationalReadiness(getOperationalReadiness("insurance")),
      ],
    };
  }),

  /**
   * Starts a tracked provider hand-off for this tenant. It never accepts a secret
   * or marks a provider ACTIVE: the return journey must pass a real health check.
   */
  beginConnection: enterpriseProcedure("integrations", "integrations").input(z.object({ integrationId: z.string().trim().pipe(setupIntegrationId) })).mutation(async ({ ctx, input }) => {
    requireIntegrationManager(ctx.user);
    rejectCameraSetupSave(input.integrationId);
    const entry = getIntegrationCatalogEntry(input.integrationId);
    if (!entry) throw new Error("نوع التكامل غير معروف");
    const tenantId = resolveTenantId(ctx.user);
    const db = await getDb();
    if (!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE",message:"تعذر حفظ طلب الربط"});
    const outcome = await db.transaction(async tx => {
      await tx.execute(sql`SELECT id FROM tenants WHERE id=${tenantId} FOR UPDATE`);
      const found = await tx.execute(sql`SELECT id,status FROM integration_registry WHERE tenant_id=${tenantId} AND integration_type=${entry.id} ORDER BY id DESC LIMIT 1 FOR UPDATE`);
      const existing = found.rows[0] as {id:number;status:string}|undefined;
      const socialStart = getSocialAdapter(entry.id)
        ? decideSocialConnectionStart(existing?.status)
        : { started: true, state: "AWAITING_AUTHORIZATION", alreadyEstablished: false };
      // Reopening an already verified connection must not downgrade it. A local
      // disconnect (or legacy NOT_CONFIGURED row), however, must be re-armed
      // durably; returning AWAITING_AUTHORIZATION while leaving DISABLED in the
      // registry makes the next screen falsely report that setup never started.
      if (!existing) await tx.execute(sql`INSERT INTO integration_registry
        (tenant_id,name,integration_type,status,config,last_checked_at,last_check_result,is_enabled)
        VALUES(${tenantId},${entry.nameAr},${entry.id},'AWAITING_AUTHORIZATION','{}'::jsonb,NOW(),'AWAITING_AUTH',false)`);
      else if (socialStart.started) await tx.execute(sql`UPDATE integration_registry
        SET config=(COALESCE(config,'{}'::jsonb)
              - 'encryptedCredential' - 'credentialProvider' - 'providerIdentity'),
            status='AWAITING_AUTHORIZATION', is_enabled=false,
            last_checked_at=NOW(), last_check_result='AWAITING_AUTH', updated_at=NOW()
        WHERE tenant_id=${tenantId} AND id=${existing.id}
          AND status IN ('DISABLED','NOT_CONFIGURED','disabled','not_configured')`);
      await tx.execute(sql`INSERT INTO audit_trail(tenant_id,actor_id,action,entity_type,entity_id,new_value)
        VALUES(${tenantId},${ctx.user.openId},
          ${socialStart.started ? "INTEGRATION_CONNECTION_REQUESTED" : "INTEGRATION_CONNECTION_HANDOFF_SUPPRESSED"},
          'integration',${entry.id},
          ${JSON.stringify({
            mode: entry.connectionMode,
            durableState: socialStart.state,
            alreadyEstablished: socialStart.alreadyEstablished,
          })}::jsonb)`);
      return socialStart;
    });
    return {
      started: outcome.started,
      integrationId: entry.id,
      connectionMode: entry.connectionMode,
      startUrl: outcome.started ? entry.startUrl : null,
      prerequisiteAr: entry.prerequisiteAr,
      state: outcome.state,
      alreadyEstablished: outcome.alreadyEstablished,
    };
  }),


  getSetup: enterpriseProcedure("integrations", "integrations")
    .input(z.object({integrationId:setupIntegrationId}).strict())
    .query(async({ctx,input}) => {
      const tenantId = resolveTenantId(ctx.user);
      const rows = await q<{setup:unknown;status:string;last_checked_at:string|null;last_check_result:string|null}>(sql`SELECT config->'setup' AS setup,status,last_checked_at,last_check_result FROM integration_registry WHERE tenant_id=${tenantId} AND integration_type=${input.integrationId} ORDER BY id DESC LIMIT 1`);
      const row=rows[0];
      const parsed=setupSchema.safeParse(row?.setup);
      return {setup:parsed.success?parsed.data:null,status:row?.status??"NOT_CONFIGURED",checkedAt:row?.last_checked_at??null,verification:row?.last_check_result==="AUTH_OK_NO_SYNC"?"AUTH_VERIFIED_SYNC_UNTESTED":"UNVERIFIED"};
    }),

  saveSetup: enterpriseProcedure("integrations", "integrations").input(setupSchema)
    .mutation(async({ctx,input})=>{
      requireIntegrationManager(ctx.user);
      rejectCameraSetupSave(input.integrationId);
      const entry=getIntegrationCatalogEntry(input.integrationId);
      if(!entry) throw new TRPCError({code:"BAD_REQUEST",message:"نوع الربط غير معروف"});
      const db=await getDb(); if(!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE"});
      const tenantId=resolveTenantId(ctx.user);
      return db.transaction(async tx=>{
        await tx.execute(sql`SELECT id FROM tenants WHERE id=${tenantId} FOR UPDATE`);
        const rows=await tx.execute(sql`SELECT id,status FROM integration_registry WHERE tenant_id=${tenantId} AND integration_type=${entry.id} ORDER BY id DESC LIMIT 1 FOR UPDATE`);
        const existing=rows.rows[0] as {id:number;status:string}|undefined;
        if (getSocialAdapter(entry.id) && !canCommitSocialCredential(existing?.status))
          throw new TRPCError({
            code:"CONFLICT",
            message:"انتهت محاولة التفويض أو أُلغي الربط؛ ابدأ التفويض مجددًا",
          });
        if(existing) await tx.execute(sql`UPDATE integration_registry SET config=COALESCE(config,'{}'::jsonb)||jsonb_build_object('setup',${JSON.stringify(input)}::jsonb),updated_at=NOW() WHERE id=${existing.id} AND tenant_id=${tenantId}`);
        else await tx.execute(sql`INSERT INTO integration_registry(tenant_id,name,integration_type,status,config,is_enabled) VALUES(${tenantId},${entry.nameAr},${entry.id},'AWAITING_AUTHORIZATION',jsonb_build_object('setup',${JSON.stringify(input)}::jsonb),false)`);
        await tx.execute(sql`INSERT INTO audit_trail(tenant_id,actor_id,action,entity_type,entity_id,new_value) VALUES(${tenantId},${ctx.user.openId},'CONNECTION_SETUP_SAVED','integration',${entry.id},'{"metadataOnly":true}'::jsonb)`);
        return {saved:true,providerConnected:false};
      });
    }),

  saveCredential: admittedEnterpriseProcedure("integrations","integrations").input(credentialSchema)
    .mutation(async({ctx,input})=>{
      requireIntegrationManager(ctx.user);
      const encrypted=encryptSecret(JSON.stringify(input));
      const proof=await probeCustomerCredential(input);
      if(!proof.verified) throw new TRPCError({code:"PRECONDITION_FAILED",message:proof.code});
      const entry=getIntegrationCatalogEntry(input.integrationId)!;
      const db=await getDb(); if(!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE"});
      const tenantId=resolveTenantId(ctx.user);
      await db.transaction(async tx=>{
        await tx.execute(sql`SELECT id FROM tenants WHERE id=${tenantId} FOR UPDATE`);
        const rows=await tx.execute(sql`SELECT id,status FROM integration_registry WHERE tenant_id=${tenantId} AND integration_type=${entry.id} ORDER BY id DESC LIMIT 1 FOR UPDATE`);
        const existing=rows.rows[0] as {id:number;status:string}|undefined;
        // A provider proof may finish after the tenant locally disconnects.
        // Re-check the durable handoff state under the row lock so the stale
        // proof cannot recreate a social credential that disconnect removed.
        if (getSocialAdapter(entry.id) && !canCommitSocialCredential(existing?.status))
          throw new TRPCError({
            code:"CONFLICT",
            message:"انتهت محاولة التفويض أو أُلغي الربط؛ ابدأ التفويض مجددًا",
          });
        if (!proof.providerIdentity)
          throw new TRPCError({code:"PRECONDITION_FAILED",message:"تعذر ربط هوية حساب المزود"});
        const cfg=JSON.stringify({
          encryptedCredential:encrypted,
          credentialProvider:entry.id,
          providerIdentity:proof.providerIdentity,
        });
        if(existing) await tx.execute(sql`UPDATE integration_registry SET config=COALESCE(config,'{}'::jsonb)||${cfg}::jsonb,status='AUTH_VERIFIED',is_enabled=false,last_checked_at=NOW(),last_check_result='AUTH_OK_NO_SYNC',updated_at=NOW() WHERE tenant_id=${tenantId} AND id=${existing.id}`);
        else await tx.execute(sql`INSERT INTO integration_registry(tenant_id,name,integration_type,status,config,is_enabled,last_checked_at,last_check_result) VALUES(${tenantId},${entry.nameAr},${entry.id},'AUTH_VERIFIED',${cfg}::jsonb,false,NOW(),'AUTH_OK_NO_SYNC')`);
        await tx.execute(sql`INSERT INTO audit_trail(tenant_id,actor_id,action,entity_type,entity_id,new_value) VALUES(${tenantId},${ctx.user.openId},'CONNECTION_AUTH_VERIFIED','integration',${entry.id},'{"syncVerified":false}'::jsonb)`);
      });
      return {verified:true,code:proof.code,syncVerified:false};
    }),

  verifyConnection: admittedEnterpriseProcedure("integrations","integrations")
    .input(z.object({integrationId:z.enum(["telegram","salla","zid","whatsapp"])}).strict())
    .mutation(async({ctx,input})=>{
      requireIntegrationManager(ctx.user);
      const tenantId=resolveTenantId(ctx.user);
      const rows=await q<{id:number;encrypted:string|null;provider_identity:string|null}>(sql`SELECT id,config->>'encryptedCredential' AS encrypted,config->>'providerIdentity' AS provider_identity FROM integration_registry WHERE tenant_id=${tenantId} AND integration_type=${input.integrationId} ORDER BY id DESC LIMIT 1`);
      const row=rows[0];
      if(!row?.encrypted || !row.provider_identity) throw new TRPCError({code:"PRECONDITION_FAILED",message:"أكمل التفويض وربط هوية المزود أولاً"});
      let credential;
      try { credential=credentialSchema.parse(JSON.parse(decryptSecret(row.encrypted))); }
      catch {throw new TRPCError({code:"PRECONDITION_FAILED",message:"تعذر قراءة التفويض المحمي"});}
      if(credential.integrationId!==input.integrationId) throw new TRPCError({code:"PRECONDITION_FAILED",message:"تفويض غير مطابق"});
      const proof=await probeCustomerCredential(credential);
      const identityMatches =
        proof.verified && proof.providerIdentity === row.provider_identity;
      const effectiveProof = identityMatches
        ? proof
        : {
            verified: false as const,
            code: proof.verified ? "PROVIDER_IDENTITY_CHANGED" : proof.code,
          };
      const persisted=await q<{id:number}>(sql`UPDATE integration_registry SET status=${effectiveProof.verified?"AUTH_VERIFIED":"DEGRADED"},is_enabled=false,last_checked_at=NOW(),last_check_result=${effectiveProof.verified?"AUTH_OK_NO_SYNC":effectiveProof.code==="RATE_LIMITED"?"RATE_LIMITED":"AUTH_FAILED"},updated_at=NOW() WHERE tenant_id=${tenantId} AND id=${row.id} AND config->>'encryptedCredential'=${row.encrypted} AND config->>'providerIdentity'=${row.provider_identity} RETURNING id`);
      return finalizeCredentialVerification(effectiveProof, persisted.length === 1);
    }),

  disconnectSocial: enterpriseProcedure("integrations","integrations")
    .input(z.object({ integrationId: z.enum(SOCIAL_ADAPTER_IDS) }).strict())
    .mutation(async ({ ctx, input }) => {
      requireIntegrationManager(ctx.user);
      const tenantId = resolveTenantId(ctx.user);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE" });
      return db.transaction(async tx => {
        const rows = await tx.execute(sql`SELECT id FROM integration_registry
          WHERE tenant_id=${tenantId} AND integration_type=${input.integrationId}
          ORDER BY id DESC LIMIT 1 FOR UPDATE`);
        const row = rows.rows[0] as { id: number } | undefined;
        if (!row)
          return {
            disconnected: false,
            state: "NOT_CONNECTED" as const,
            providerRevocationVerified: false as const,
          };
        await tx.execute(sql`UPDATE integration_registry
          SET config=(COALESCE(config,'{}'::jsonb) - 'encryptedCredential' - 'credentialProvider' - 'providerIdentity'),
              status='DISABLED', is_enabled=false, last_checked_at=NOW(),
              last_check_result='DISCONNECTED_LOCAL', updated_at=NOW()
          WHERE tenant_id=${tenantId} AND id=${row.id}`);
        await tx.execute(sql`INSERT INTO audit_trail
          (tenant_id,actor_id,action,entity_type,entity_id,new_value)
          VALUES(${tenantId},${ctx.user.openId},'SOCIAL_CONNECTION_DISCONNECTED_LOCAL',
            'integration',${input.integrationId},
            '{"providerRevocationVerified":false,"outboundMessages":0}'::jsonb)`);
        return {
          disconnected: true,
          state: "DISCONNECTED_LOCAL" as const,
          providerRevocationVerified: false as const,
        };
      });
    }),

  listTemplates: enterpriseProcedure("integrations","integrations").query(async({ctx})=>{
    const tenantId=resolveTenantId(ctx.user);
    const rows=await q<{items:unknown}>(sql`SELECT settings->'customerStepTemplates' AS items FROM tenants WHERE id=${tenantId}`);
    const items=Array.isArray(rows[0]?.items)?rows[0].items:[];
    return items.flatMap(item=>{
      const parsed=templateSchema.safeParse({name:item?.name,steps:item?.steps});
      return parsed.success&&typeof item?.id==="string"&&typeof item?.createdAt==="string"
        ?[{...parsed.data,id:item.id,state:"DRAFT" as const,createdAt:item.createdAt}]:[];
    });
  }),

  saveTemplate: enterpriseProcedure("integrations","integrations").input(templateSchema)
    .mutation(async({ctx,input})=>{
      requireIntegrationManager(ctx.user);
      const permitted=new Set(ctx.enterpriseAccess.enabledModules);
      if(input.steps.some(id=>!permitted.has(TEMPLATE_STEPS.find(step=>step.id===id)!.module)))
        throw new TRPCError({code:"FORBIDDEN",message:"اختر خطوات ضمن حزمة المؤسسة"});
      const db=await getDb();if(!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE"});
      const tenantId=resolveTenantId(ctx.user);
      const template:CustomerTemplate={...input,id:randomUUID(),state:"DRAFT",createdAt:new Date().toISOString()};
      return db.transaction(async tx=>{
        const rows=await tx.execute(sql`SELECT settings->'customerStepTemplates' AS items FROM tenants WHERE id=${tenantId} FOR UPDATE`);
        const raw=rows.rows[0] as {items:unknown}|undefined;
        const items=Array.isArray(raw?.items)?raw.items:[];
        if(items.length>=50) throw new TRPCError({code:"PRECONDITION_FAILED",message:"وصلت إلى حد القوالب"});
        if(items.some(item=>item?.name===input.name)) throw new TRPCError({code:"CONFLICT",message:"اسم القالب مسجل مسبقًا"});
        await tx.execute(sql`UPDATE tenants SET settings=jsonb_set(COALESCE(settings,'{}'::jsonb),'{customerStepTemplates}',${JSON.stringify([...items,template])}::jsonb,true) WHERE id=${tenantId}`);
        await tx.execute(sql`INSERT INTO audit_trail(tenant_id,actor_id,action,entity_type,entity_id,new_value) VALUES(${tenantId},${ctx.user.openId},'CUSTOMER_STEP_TEMPLATE_SAVED','step_template',${template.id},'{"state":"DRAFT"}'::jsonb)`);
        return template;
      });
    }),

  list: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    return q<IntegrationRow>(sql`SELECT id,tenant_id,name,integration_type,status,last_checked_at,last_check_result,is_enabled,created_at,updated_at FROM integration_registry WHERE tenant_id = ${tenantId} ORDER BY name`);
  }),

  updateStatus: protectedProcedure.input(z.object({ id: z.number().int().positive(), status: ownerRequestedConnectionStatus })).mutation(async ({ ctx, input }) => {
    requireIntegrationManager(ctx.user);
    const tenantId = resolveTenantId(ctx.user);
    const status = input.status;
    await exec(sql`UPDATE integration_registry SET status = ${status}, last_checked_at = NOW(),
      last_check_result = ${status}, updated_at = NOW()
      WHERE id = ${input.id} AND tenant_id = ${tenantId}`);
    await audit(tenantId, ctx.user.openId, "INTEGRATION_STATUS_UPDATED", String(input.id), { status });
    return { success: true };
  }),

  listApiKeys: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    return q<ApiKeyListRow>(sql`SELECT id, name, key_prefix, key_hint, scopes, rate_limit,
      last_used_at, expires_at, is_active, created_at
      FROM api_keys WHERE tenant_id = ${tenantId} ORDER BY created_at DESC`);
  }),

  createApiKey: protectedProcedure.input(z.object({
    name: z.string().min(2).max(128),
    scopes: z.array(z.string().min(1).max(128)).max(50).default([]),
    rateLimit: z.number().int().min(1).max(1000000).default(1000),
    expiresAt: z.string().datetime().optional(),
  })).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user);
    const rawKey = `hrb_${randomBytes(32).toString("base64url")}`;
    const prefix = rawKey.slice(0, 12);
    const hint = rawKey.slice(-4);
    const hash = createHash("sha256").update(rawKey, "utf8").digest("hex");
    const rows = await q<{ id: number }>(sql`INSERT INTO api_keys
      (tenant_id, name, key_hash, key_prefix, key_hint, scopes, rate_limit,
       expires_at, created_by, is_active)
      VALUES (${tenantId}, ${input.name}, ${hash}, ${prefix}, ${hint},
        ${JSON.stringify(input.scopes)}::jsonb, ${input.rateLimit},
        ${input.expiresAt ? new Date(input.expiresAt) : null}, ${ctx.user.openId}, true)
      RETURNING id`);
    const id = rows[0]?.id;
    if (!id) throw new Error("API key insert failed");
    await audit(tenantId, ctx.user.openId, "API_KEY_CREATED", String(id), { prefix, scopes: input.scopes });
    return { success: true, id, key: rawKey, prefix, hint };
  }),

  revokeApiKey: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user);
    await exec(sql`UPDATE api_keys SET is_active = false WHERE id = ${input.id} AND tenant_id = ${tenantId}`);
    await audit(tenantId, ctx.user.openId, "API_KEY_REVOKED", String(input.id));
    return { success: true };
  }),

  getStats: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const integrations = await q<{ total: number; active: number; not_configured: number }>(sql`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
      COUNT(*) FILTER (WHERE status = 'NOT_CONFIGURED')::int AS not_configured
      FROM integration_registry WHERE tenant_id = ${tenantId}`);
    const keys = await q<{ total_keys: number; active_keys: number }>(sql`SELECT
      COUNT(*)::int AS total_keys,
      COUNT(*) FILTER (WHERE is_active = true)::int AS active_keys
      FROM api_keys WHERE tenant_id = ${tenantId}`);
    return { ...(integrations[0] ?? {}), ...(keys[0] ?? {}) };
  }),
});


