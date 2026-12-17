import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import {
  caseListSchema, createCaseSchema, nextCasePhase, updateCaseSchema,
  type HrCaseRow,
} from "../../shared/hrCase";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { isTenantAdminRole } from "../auth/tenantAdminRole";
import { requireDb } from "./_helpers";

// Until a dedicated HR reviewer grant exists, restrict every operation to a
// current tenant admin with HR permission and a legally admitted organization.
const access = admittedEnterpriseProcedure("hr", "hr").use(({ ctx, next }) => {
  if (ctx.user.role !== "admin" || !isTenantAdminRole(ctx.user.tenantRole))
    throw new TRPCError({ code: "FORBIDDEN", message: "إدارة هذه الملفات تتطلب مدير المؤسسة وصلاحية الموارد البشرية" });
  return next({ctx});
});

type Db = Awaited<ReturnType<typeof requireDb>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

async function lockAuthority(tx: Tx, tenant: string, actor: number) {
  const result = await tx.execute(sql`
    SELECT 1 FROM users u JOIN tenant_memberships m ON m.user_open_id=u.openid
    WHERE u.id=${actor} AND u.status='active' AND u.role='admin'
      AND m.tenant_id=${tenant} AND m.status='active'
      AND lower(btrim(m.tenant_role)) IN ('admin','tenant_admin','owner','business_owner')
    FOR SHARE OF u,m
  `);
  if (result.rows.length !== 1) throw new TRPCError({code:"FORBIDDEN", message:"تعذّر إثبات صلاحية مدير المؤسسة"});
}

async function audit(tx:Tx, tenant:string, actor:string, id:string, phase:string, revision:number) {
  await tx.execute(sql`
    INSERT INTO audit_trail(tenant_id,actor_id,action,entity_type,entity_id,new_value)
    VALUES (${tenant},${actor},'HR_CASE_CHANGED','hr_case',${id},
      ${JSON.stringify({phase,revision})}::jsonb)
  `);
}

function conflict(): never {
  throw new TRPCError({code:"CONFLICT", message:"السجل مكرر أو تغيّرت حالته. حدّث القائمة قبل المتابعة."});
}

export const hrCasesRouter = router({
  list: access.input(caseListSchema).query(async ({ctx,input}) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT h.id, h.title, to_char(h.scheduled_on,'YYYY-MM-DD') AS "scheduledOn",
             h.candidate_ref AS "candidateRef", e.employee_no AS "employeeNo",
             e.name AS "employeeName", h.phase, h.revision, h.note, h.score, h.minutes, h.recommendation
      FROM hr_case_files h
      LEFT JOIN employees e ON e.id=h.employee_id AND e.tenant_id=h.tenant_id
      WHERE h.tenant_id=${ctx.tenantId} AND h.kind=${input.kind}
        AND (h.phase IN ('completed','cancelled'))=${input.archived}
      ORDER BY h.scheduled_on DESC,h.id DESC
      LIMIT 26 OFFSET ${25*input.page}
    `);
    return { items: result.rows.slice(0,25) as unknown as HrCaseRow[], more: result.rows.length > 25 };
  }),

  create: access.input(createCaseSchema).mutation(async ({ctx,input}) => {
    const db = await requireDb();
    const tenant = ctx.tenantId;
    return db.transaction(async tx => {
      await lockAuthority(tx,tenant,ctx.user.id);
      let employeeId: number | null = null;
      if (input.employeeNo !== null) {
        const employee = await tx.execute(sql`
          SELECT id FROM employees
          WHERE tenant_id=${tenant} AND employee_no=${input.employeeNo} AND status='active'
          FOR SHARE
        `);
        if (employee.rows.length !== 1)
          throw new TRPCError({code:"NOT_FOUND", message:"تحقق من الرقم الوظيفي وحالة الموظف في هذه المؤسسة"});
        employeeId = Number(employee.rows[0].id);
      }
      const id = randomUUID();
      const created = await tx.execute(sql`
        INSERT INTO hr_case_files(id,tenant_id,request_id,kind,title,scheduled_on,
          employee_id,candidate_ref,created_by,updated_by)
        VALUES (${id}::uuid,${tenant},${input.requestId}::uuid,${input.kind},${input.title},
          ${input.scheduledOn}::date,${employeeId},${input.candidateRef},${ctx.user.id},${ctx.user.id})
        ON CONFLICT DO NOTHING RETURNING id
      `);
      if (created.rows.length !== 1) {
        const existing = await tx.execute(sql`
          SELECT id FROM hr_case_files
          WHERE tenant_id=${tenant} AND request_id=${input.requestId}::uuid AND created_by=${ctx.user.id}
            AND kind=${input.kind} AND title=${input.title} AND scheduled_on=${input.scheduledOn}::date
            AND employee_id IS NOT DISTINCT FROM ${employeeId}::integer
            AND candidate_ref IS NOT DISTINCT FROM ${input.candidateRef}::text
        `);
        if (existing.rows.length !== 1) conflict();
        return {id:String(existing.rows[0].id), replayed:true};
      }
      await audit(tx,tenant,ctx.user.openId,id,"open",1);
      return {id,replayed:false};
    });
  }),

  advance: access.input(updateCaseSchema).mutation(async ({ctx,input}) => {
    const db = await requireDb();
    const tenant = ctx.tenantId;
    return db.transaction(async tx => {
      await lockAuthority(tx,tenant,ctx.user.id);
      const found = await tx.execute(sql`
        SELECT phase,revision FROM hr_case_files
        WHERE tenant_id=${tenant} AND id=${input.id}::uuid AND kind=${input.kind} FOR UPDATE
      `);
      if (!found.rows.length)
        throw new TRPCError({code:"NOT_FOUND", message:"الملف غير متاح داخل المؤسسة"});
      const current = found.rows[0] as Pick<HrCaseRow,"phase"|"revision">;
      const next = nextCasePhase(current.phase,input.action);
      if (!next || current.revision !== input.revision) conflict();
      const updated = await tx.execute(sql`
        UPDATE hr_case_files SET phase=${next},note=${input.note},score=${input.score},
          minutes=${input.minutes},recommendation=${input.recommendation},
          revision=revision+1,updated_at=now(),updated_by=${ctx.user.id}
        WHERE tenant_id=${tenant} AND id=${input.id}::uuid
          AND kind=${input.kind} AND revision=${input.revision} RETURNING revision
      `);
      if (updated.rows.length !== 1) conflict();
      await audit(tx,tenant,ctx.user.openId,input.id,next,input.revision+1);
      return {id:input.id,phase:next,revision:input.revision+1};
    });
  }),
});
