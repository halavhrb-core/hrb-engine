import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { TrpcContext } from "../_core/context";
import { resolveTenantId } from "../_core/tenant";
import { assertLegalDataAdmission } from "../_core/legalDataAdmission";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import { getDb } from "../db";
import {
  TENANT_COMMANDS,
  commandById,
  containsCommandSecret,
  parseTenantCommand,
  validateCommandValues,
  type TenantCommand,
  type TenantCommandReply,
  type CommandReceipt,
} from "../../shared/tenant-commands";
import { dispatchTenantCommand } from "./tenantCommandAdapters";

export const executeTenantCommandSchema = z
  .object({
    commandId: z.string().min(3).max(64),
    values: z.record(z.string().max(64), z.string().max(500)),
    requestId: z.string().uuid(),
    consent: z.literal(true),
  })
  .strict();
type Input = z.infer<typeof executeTenantCommandSchema>;
const PREFIX = "tenant-command.";
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
async function database() {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "تعذر الاتصال بقاعدة البيانات",
    });
  return db;
}
async function authorize(ctx: TrpcContext, command: TenantCommand) {
  const tenantId = resolveTenantId(ctx.user);
  if (ctx.user?.status && ctx.user.status !== "active")
    throw new TRPCError({ code: "FORBIDDEN" });
  await assertLegalDataAdmission(tenantId);
  await assertEnterpriseAccess(ctx.user!, command.module, command.module);
  if (command.writes && ctx.user!.role !== "admin")
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "تنفيذ هذا التغيير يتطلب مدير المؤسسة؛ المحادثة لا توسع صلاحيات حسابك.",
    });
  return tenantId;
}
export async function executeTenantCommand(
  ctx: TrpcContext,
  raw: Input
): Promise<TenantCommandReply> {
  const input = executeTenantCommandSchema.parse(raw),
    command = commandById(input.commandId);
  if (!command)
    throw new TRPCError({ code: "BAD_REQUEST", message: "العملية غير مدعومة" });
  const tenant = await authorize(ctx, command),
    validated = validateCommandValues(command, input.values);
  if (validated.issues.length)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "أكمل البيانات: " + validated.issues.join("، "),
    });
  const values = Object.fromEntries(
    Object.entries(validated.values).sort(([a], [b]) => a.localeCompare(b))
  );
  const requestHash = digest(JSON.stringify({ id: command.id, values }));
  const key = PREFIX + digest(ctx.user!.id + ":" + input.requestId),
    db = await database(),
    actionId = randomUUID();
  // Claim before any effect. An interrupted claim never automatically retries a mutation.
  const inserted =
    await db.execute(sql`INSERT INTO ai_business_service_actions(action_id,tenant_id,requested_by,service_id,action_mode,execution_policy,status,request_snapshot,idempotency_key,correlation_id)
    VALUES(${actionId},${tenant},${ctx.user!.id},${PREFIX + command.id},'EXECUTE',${command.writes ? "INTERNAL_ARTIFACT" : "READ_ONLY_ANALYSIS"},'PROCESSING',${JSON.stringify({ requestHash, commandId: command.id, values, consentSource: "EXPLICIT_USER_COMMAND", externalProcessing: false })}::jsonb,${key},${actionId})
    ON CONFLICT(tenant_id,idempotency_key) DO NOTHING RETURNING action_id`);
  if (!inserted.rows.length) {
    const previous = await db.execute(
      sql`SELECT action_id,request_snapshot,result_snapshot FROM ai_business_service_actions WHERE tenant_id=${tenant} AND requested_by=${ctx.user!.id} AND idempotency_key=${key}`
    );
    const row = previous.rows[0] as
      | {
          action_id: string;
          request_snapshot: { requestHash?: string };
          result_snapshot?: CommandReceipt;
        }
      | undefined;
    if (!row || row.request_snapshot.requestHash !== requestHash)
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "لا يمكن تغيير بيانات طلب أُرسل سابقًا. أنشئ طلبًا مستقلًا للتغيير الجديد.",
      });
    const receipt: CommandReceipt = row.result_snapshot?.actionId
      ? { ...row.result_snapshot, deduplicated: true }
      : {
          actionId: row.action_id,
          commandId: command.id,
          status: "PROCESSING",
          response:
            "الطلب قيد التنفيذ أو ينتظر التحقق بعد انقطاع. لم أكرر العملية؛ راجع سجل التنفيذ قبل إرسال طلب جديد.",
          at: new Date().toISOString(),
          deduplicated: true,
        };
    return {
      status: receipt.status,
      response: receipt.response,
      correlationId: receipt.actionId,
      provider: "HRB Internal",
      receipt,
    };
  }
  let receipt: CommandReceipt;
  try {
    const outcome = await dispatchTenantCommand(ctx, command, values);
    receipt = {
      actionId,
      commandId: command.id,
      at: new Date().toISOString(),
      ...outcome,
    };
    const { invitePath, ...durable } = receipt; // One-time invitation is never persisted in receipts/history.
    await db.transaction(async tx => {
      await tx.execute(
        sql`UPDATE ai_business_service_actions SET status=${outcome.status === "BLOCKED" ? "BLOCKED" : command.writes ? "READY" : "COMPLETED_READ_ONLY"},result_snapshot=${JSON.stringify(durable)}::jsonb,updated_at=now() WHERE tenant_id=${tenant} AND requested_by=${ctx.user!.id} AND action_id=${actionId}`
      );
      await tx.execute(
        sql`INSERT INTO business_onboarding_audit_log(tenant_id,action,actor_id,correlation_id,subject_type,subject_ref,detail) VALUES(${tenant},'TENANT_COMMAND_RESULT',${ctx.user!.id},${actionId},'tenant_command',${outcome.resourceId ?? actionId},${JSON.stringify({ commandId: command.id, status: outcome.status, source: "HRB", secretStored: false })}::jsonb)`
      );
    });
  } catch (error) {
    // Native validation/authorization failures have no success receipt. Unknown failures may have committed.
    const denied =
      error instanceof TRPCError &&
      [
        "BAD_REQUEST",
        "FORBIDDEN",
        "UNAUTHORIZED",
        "NOT_FOUND",
        "PRECONDITION_FAILED",
        "CONFLICT",
      ].includes(error.code);
    receipt = {
      actionId,
      commandId: command.id,
      status: denied ? "BLOCKED" : "UNVERIFIED",
      at: new Date().toISOString(),
      response: denied
        ? "لم تكتمل العملية: تحقق من صلاحية الخدمة وصحة البيانات والموقع المختار. رقم العملية محفوظ للمراجعة."
        : "تعذر إثبات اكتمال العملية. قد تكون توقفت قبل الحفظ أو بعده؛ لم أكررها تلقائيًا. احتفظ برقم العملية للمراجعة بدل إعادة الإضافة.",
    };
    await db
      .execute(
        sql`UPDATE ai_business_service_actions SET status='BLOCKED',result_snapshot=${JSON.stringify(receipt)}::jsonb,updated_at=now() WHERE tenant_id=${tenant} AND requested_by=${ctx.user!.id} AND action_id=${actionId}`
      )
      .catch(() => undefined);
  }
  return {
    status: receipt.status,
    response: receipt.response,
    correlationId: actionId,
    provider: "HRB Internal",
    receipt,
  };
}
export async function handleTenantCommand(
  ctx: TrpcContext,
  input: { message: string; requestId?: string; history?: Array<{content:string}> }
): Promise<TenantCommandReply | null> {
  if (containsCommandSecret(input.message) || input.history?.some(item => containsCommandSecret(item.content)))
    return {
      status: "BLOCKED",
      response:
        "لا ترسل كلمات المرور أو رموز التحقق أو مفاتيح الربط في المحادثة. لم أرسل الرسالة إلى أي مزود ذكاء ولم أنفذ إجراءً منها.",
      provider: "HRB Internal",
      correlationId: null,
    };
  const parsed = parseTenantCommand(input.message);
  if (!parsed) return null;
  await authorize(ctx, parsed.command);
  const validated = validateCommandValues(parsed.command, parsed.values),
    issues = [...parsed.issues, ...validated.issues];
  if (issues.length || (!input.requestId && parsed.command.writes))
    return {
      status: "NEEDS_INPUT",
      response: issues.length
        ? "أستطيع تنفيذ الطلب من هنا. أكمل البيانات في البطاقة؛ لن أفترض كمية أو تكلفة أو مساحة."
        : "راجع بيانات العملية ثم اضغط التنفيذ من البطاقة.",
      provider: "HRB Internal",
      correlationId: null,
      command: {
        id: parsed.command.id,
        values: validated.values,
        issues,
        requestId: input.requestId ?? randomUUID(),
      },
    };
  return executeTenantCommand(ctx, {
    commandId: parsed.command.id,
    values: validated.values,
    requestId: input.requestId ?? randomUUID(),
    consent: true,
  });
}
export async function recentTenantCommands(
  ctx: TrpcContext
): Promise<CommandReceipt[]> {
  const tenant = resolveTenantId(ctx.user);
  await assertLegalDataAdmission(tenant);
  const db = await database();
  const result = await db.execute(
    sql`SELECT action_id,service_id,result_snapshot,created_at FROM ai_business_service_actions WHERE tenant_id=${tenant} AND requested_by=${ctx.user!.id} AND service_id LIKE 'tenant-command.%' ORDER BY created_at DESC LIMIT 15`
  );
  const receipts: CommandReceipt[] = [];
  for (const raw of result.rows) {
    const row = raw as {
      action_id: string;
      service_id: string;
      result_snapshot: CommandReceipt;
      created_at: string;
    };
    const command = commandById(row.service_id.slice(PREFIX.length));
    if (!command) continue;
    try {
      await authorize(ctx, command);
    } catch {
      continue;
    }
    receipts.push(
      row.result_snapshot?.actionId
        ? row.result_snapshot
        : {
            actionId: row.action_id,
            commandId: command.id,
            status: "PROCESSING",
            response:
              "الطلب مسجل وينتظر نتيجة مؤكدة؛ لن يُعاد تنفيذه تلقائيًا.",
            at: new Date(row.created_at).toISOString(),
          }
    );
  }
  return receipts;
}
export async function tenantCommandOptions(ctx: TrpcContext) {
  const tenant = resolveTenantId(ctx.user);
  await assertLegalDataAdmission(tenant);
  const db = await database();
  const available: string[] = [],
    access = new Map<string, boolean>();
  for (const command of TENANT_COMMANDS) {
    if (!access.has(command.module)) {
      try {
        await assertEnterpriseAccess(ctx.user!, command.module, command.module);
        access.set(command.module, true);
      } catch {
        access.set(command.module, false);
      }
    }
    if (
      access.get(command.module) &&
      (!command.writes || ctx.user!.role === "admin")
    )
      available.push(command.id);
  }
  const needSites = TENANT_COMMANDS.some(
    c => available.includes(c.id) && c.fields.some(f => f.reference === "site")
  );
  const sites = needSites
    ? (
        await db.execute(
          sql`SELECT id,name FROM branches WHERE tenant_id=${tenant} AND is_active=true ORDER BY name LIMIT 200`
        )
      ).rows
    : [];
  const warehouses = available.includes("inventory.create")
    ? (
        await db.execute(
          sql`SELECT id,name FROM warehouses WHERE tenant_id=${tenant} AND is_active=true ORDER BY name LIMIT 200`
        )
      ).rows
    : [];
  return {
    available,
    sites: sites as Array<{ id: number; name: string }>,
    warehouses: warehouses as Array<{ id: number; name: string }>,
  };
}
