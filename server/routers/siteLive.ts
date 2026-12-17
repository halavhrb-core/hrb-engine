import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { requireDb } from "./_helpers";
import {
  SITE_SOURCE_OPTIONS,
  siteLinkAssessment,
  siteRecordingCapability,
} from "../../shared/site-live";
const access = admittedEnterpriseProcedure("monitoring", "monitoring");
const secret = z.string().regex(/^[a-f0-9]{64}$/);
const linkRef = z
  .object({ id: z.string().uuid(), publisherToken: secret.optional() })
  .strict();
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const random = () => randomBytes(32).toString("hex");
type Row = {
  id: string;
  tenant_id: string;
  branch_id: number;
  name: string;
  source_kind: "BROWSER_CAMERA" | "BROWSER_SCREEN";
  created_by: number;
  publisher_user_id: number | null;
  publisher_hash: string | null;
  status: string;
  allow_recording: boolean;
  session_expires_at: Date | string;
  invite_expires_at: Date | string;
};
function fail() {
  throw new TRPCError({
    code: "FORBIDDEN",
    message: "الدعوة غير صالحة لهذا الحساب، أو انتهت صلاحيتها",
  });
}
function admin(role: string) {
  if (role !== "admin")
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "إنشاء الربط وإلغاؤه لمدير المؤسسة",
    });
}
function iceServers(scope?: string, expiresAt?: number): RTCIceServer[] {
  const relaySecret = process.env.HRB_SITE_LINK_TURN_SECRET;
  const urls = (process.env.HRB_SITE_LINK_TURN_URLS || "")
    .split(",")
    .filter(u => /^turns?:[^\s]+$/.test(u));
  if (relaySecret && urls.length) {
    // Session-bound credentials; master secret never leaves this server.
    if (!scope || !expiresAt) return [{ urls }];
    const expiry = Math.floor(
      Math.min(expiresAt, Date.now() + 8 * 60 * 60 * 1000) / 1000
    );
    const username = expiry + ":" + hash(scope).slice(0, 24);
    return [
      {
        urls,
        username,
        credential: createHmac("sha1", relaySecret)
          .update(username)
          .digest("base64"),
      },
    ];
  }
  try {
    const raw = JSON.parse(
      process.env.HRB_SITE_LINK_ICE_SERVERS_JSON ||
        process.env.HRB_SUPPORT_ICE_SERVERS_JSON ||
        "[]"
    );
    if (!Array.isArray(raw)) return [];
    return raw
      .slice(0, 5)
      .filter(
        x =>
          x &&
          typeof x === "object" &&
          (typeof x.urls === "string" || Array.isArray(x.urls))
      )
      .map(x => ({
        urls: x.urls,
        username: typeof x.username === "string" ? x.username : undefined,
        credential: typeof x.credential === "string" ? x.credential : undefined,
      }));
  } catch {
    return [];
  }
}
async function authorize(
  tenant: string,
  userId: number,
  input: z.infer<typeof linkRef>
) {
  const db = await requireDb();
  const r = await db.execute(
    sql`SELECT * FROM site_live_links WHERE tenant_id=${tenant} AND id=${input.id}`
  );
  const row = r.rows[0] as unknown as Row | undefined;
  if (!row) fail();
  const actor = input.publisherToken ? "PUBLISHER" : "VIEWER";
  if (actor === "PUBLISHER") {
    if (
      row!.publisher_hash !== hash(input.publisherToken!) ||
      Number(row!.publisher_user_id) !== userId
    )
      fail();
  } else if (Number(row!.created_by) !== userId) fail();
  return { db, row: row!, actor: actor as "PUBLISHER" | "VIEWER" };
}
function active(row: Row) {
  if (
    row.status !== "ACTIVE" ||
    new Date(row.session_expires_at).getTime() <= Date.now()
  )
    fail();
}
async function audit(
  db: Awaited<ReturnType<typeof requireDb>>,
  tenant: string,
  user: number,
  id: string,
  action: string
) {
  await db.execute(sql`INSERT INTO business_onboarding_audit_log(tenant_id,action,actor_id,correlation_id,subject_type,subject_ref,detail)
 VALUES(${tenant},${action},${user},${randomUUID()},'site_live_link',${id},'{"source":"HRB","mediaStored":false}'::jsonb)`);
}
export const siteLiveRouter = router({
  capabilities: access.query(() => ({
    sources: SITE_SOURCE_OPTIONS,
    relayConfigured: iceServers().some(x =>
      JSON.stringify(x.urls).includes("turn")
    ),
    assessment: siteLinkAssessment("BROWSER_CAMERA"),
    recording: siteRecordingCapability(true),
  })),
  preview: access
    .input(z.object({ id: z.string().uuid(), token: secret }).strict())
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const r =
        await db.execute(sql`SELECT l.name,l.source_kind AS source,l.allow_recording AS "allowRecording",b.name AS "siteName"
   FROM site_live_links l JOIN branches b ON b.tenant_id=l.tenant_id AND b.id=l.branch_id
   WHERE l.tenant_id=${ctx.tenantId} AND l.id=${input.id} AND l.invite_hash=${hash(input.token)} AND l.status='INVITED' AND l.invite_expires_at>now()`);
      if (!r.rows[0]) fail();
      return r.rows[0] as {
        name: string;
        source: string;
        allowRecording: boolean;
        siteName: string;
      };
    }),
  create: access
    .input(
      z
        .object({
          siteId: z.number().int().positive(),
          name: z.string().trim().min(2).max(160),
          source: z.enum(["BROWSER_CAMERA", "BROWSER_SCREEN"]),
          allowRecording: z.boolean().default(false),
          requestId: z.string().uuid().optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      admin(ctx.user.role);
      const db = await requireDb();
      const subject = JSON.stringify([
        "HRB_SITE_INVITE_V1",
        ctx.tenantId,
        ctx.user.id,
        input.requestId,
      ]);
      const stable = hash(subject);
      const id = input.requestId
        ? `${stable.slice(0, 8)}-${stable.slice(8, 12)}-5${stable.slice(13, 16)}-8${stable.slice(17, 20)}-${stable.slice(20, 32)}`
        : randomUUID();
      const signingKey = process.env.JWT_SECRET || "";
      if (input.requestId && signingKey.length < 32)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "تعذر تهيئة إعادة المحاولة الآمنة للدعوة",
        });
      const token = input.requestId
        ? createHmac("sha256", signingKey)
            .update("HRB_SITE_INVITE_TOKEN_V1:" + id)
            .digest("hex")
        : random();
      return db.transaction(async tx => {
        // Serialize quota and replays across all sites in this tenant. Reuse the original table.
        await tx.execute(
          sql`SELECT id FROM tenants WHERE id=${ctx.tenantId} FOR UPDATE`
        );
        const site = await tx.execute(
          sql`SELECT id FROM branches WHERE tenant_id=${ctx.tenantId} AND id=${input.siteId} AND is_active=true FOR SHARE`
        );
        if (!site.rows.length) fail();
        const prior = await tx.execute(
          sql`SELECT * FROM site_live_links WHERE tenant_id=${ctx.tenantId} AND id=${id} FOR UPDATE`
        );
        const row = prior.rows[0] as
          (Row & { invite_hash: string }) | undefined;
        if (row) {
          if (
            Number(row.created_by) !== ctx.user.id ||
            Number(row.branch_id) !== input.siteId ||
            row.name !== input.name ||
            row.source_kind !== input.source ||
            row.allow_recording !== input.allowRecording
          )
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "تغيرت بيانات طلب الدعوة؛ أنشئ طلبًا جديدًا بدل تعديل الطلب السابق",
            });
          const remaining =
            new Date(row.invite_expires_at).getTime() - Date.now();
          if (
            row.status !== "INVITED" ||
            remaining <= 0 ||
            row.invite_hash !== hash(token)
          )
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "الدعوة السابقة مستخدمة أو منتهية أو أُلغي تفويضها؛ لن تُنشأ دعوة مكررة تلقائيًا",
            });
          return {
            id,
            token,
            expiresInMinutes: Math.ceil(remaining / 60000),
            deduplicated: true,
          };
        }
        const n = await tx.execute(
          sql`SELECT count(*)::int AS n FROM site_live_links WHERE tenant_id=${ctx.tenantId} AND ((status='ACTIVE' AND session_expires_at>now()) OR (status='INVITED' AND invite_expires_at>now()))`
        );
        if (Number(n.rows[0].n) >= 20)
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: "أوقف جلسة سابقة قبل إضافة اتصال جديد",
          });
        await tx.execute(sql`INSERT INTO site_live_links(id,tenant_id,branch_id,name,source_kind,created_by,invite_hash,allow_recording,invite_expires_at,session_expires_at)
          VALUES(${id},${ctx.tenantId},${input.siteId},${input.name},${input.source},${ctx.user.id},${hash(token)},${input.allowRecording},now()+interval '15 minutes',now()+interval '8 hours')`);
        await audit(
          tx as unknown as typeof db,
          ctx.tenantId,
          ctx.user.id,
          id,
          "SITE_LINK_INVITED"
        );
        return { id, token, expiresInMinutes: 15, deduplicated: false };
      });
    }),
  claim: access
    .input(
      z
        .object({
          id: z.string().uuid(),
          token: secret,
          consent: z.literal(true),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb(),
        publisherToken = random();
      return db.transaction(async tx => {
        const r =
          await tx.execute(sql`UPDATE site_live_links SET status='ACTIVE',publisher_user_id=${ctx.user.id},publisher_hash=${hash(publisherToken)},claimed_at=now()
    WHERE tenant_id=${ctx.tenantId} AND id=${input.id} AND invite_hash=${hash(input.token)} AND status='INVITED' AND invite_expires_at>now()
    RETURNING id,name,source_kind AS "source",allow_recording AS "allowRecording"`);
        if (!r.rows[0]) fail();
        await audit(
          tx as unknown as typeof db,
          ctx.tenantId,
          ctx.user.id,
          input.id,
          "SITE_LINK_ACCEPTED"
        );
        return {
          ...(r.rows[0] as {
            id: string;
            name: string;
            source: "BROWSER_CAMERA" | "BROWSER_SCREEN";
            allowRecording: boolean;
          }),
          publisherToken,
        };
      });
    }),
  list: access
    .input(
      z.object({ siteId: z.number().int().positive().optional() }).default({})
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const r =
        await db.execute(sql`SELECT id,branch_id AS "siteId",name,source_kind AS "source",status,allow_recording AS "allowRecording",CASE WHEN status='INVITED' THEN invite_expires_at ELSE session_expires_at END AS "expiresAt"
   FROM site_live_links WHERE tenant_id=${ctx.tenantId} AND created_by=${ctx.user.id}
   ${input.siteId ? sql`AND branch_id=${input.siteId}` : sql``}
   ORDER BY created_at DESC LIMIT 30`);
      return r.rows as unknown as Array<{
        id: string;
        siteId: number;
        name: string;
        source: "BROWSER_CAMERA" | "BROWSER_SCREEN";
        status: string;
        allowRecording: boolean;
        expiresAt: string;
      }>;
    }),
  status: access.input(linkRef).mutation(async ({ ctx, input }) => {
    const { row, actor } = await authorize(ctx.tenantId, ctx.user.id, input);
    const expiresAt = new Date(
      row.status === "INVITED" ? row.invite_expires_at : row.session_expires_at
    ).getTime();
    const currentStatus = expiresAt <= Date.now() ? "EXPIRED" : row.status;
    const servers =
      currentStatus === "ACTIVE"
        ? iceServers(ctx.tenantId + ":" + row.id + ":" + ctx.user.id, expiresAt)
        : [];
    return {
      status: currentStatus,
      source: row.source_kind,
      name: row.name,
      actor,
      allowRecording: row.allow_recording,
      recording: siteRecordingCapability(row.allow_recording),
      expiresAt: row.session_expires_at,
      iceServers: servers,
    };
  }),
  revoke: access
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      admin(ctx.user.role);
      const db = await requireDb();
      await db.transaction(async tx => {
        const r = await tx.execute(
          sql`UPDATE site_live_links SET status='REVOKED',publisher_hash=NULL WHERE tenant_id=${ctx.tenantId} AND id=${input.id} AND created_by=${ctx.user.id} RETURNING id`
        );
        if (!r.rows.length) fail();
        await audit(
          tx as unknown as typeof db,
          ctx.tenantId,
          ctx.user.id,
          input.id,
          "SITE_LINK_REVOKED"
        );
      });
      return { revoked: true };
    }),
  stop: access.input(linkRef).mutation(async ({ ctx, input }) => {
    const { db } = await authorize(ctx.tenantId, ctx.user.id, input);
    await db.execute(
      sql`UPDATE site_live_links SET status='ENDED',publisher_hash=NULL WHERE tenant_id=${ctx.tenantId} AND id=${input.id} AND status='ACTIVE'`
    );
    await audit(db, ctx.tenantId, ctx.user.id, input.id, "SITE_LINK_ENDED");
    return { ended: true };
  }),
  signal: access
    .input(
      linkRef.extend({
        kind: z.enum(["READY", "OFFER", "ANSWER", "ICE"]),
        payload: z.union([
          z
            .object({
              type: z.enum(["offer", "answer"]),
              sdp: z.string().max(64000),
            })
            .strict(),
          z
            .object({
              candidate: z.string().max(4000),
              sdpMid: z.string().max(100).nullable().optional(),
              sdpMLineIndex: z
                .number()
                .int()
                .min(0)
                .max(100)
                .nullable()
                .optional(),
              usernameFragment: z.string().max(256).nullable().optional(),
            })
            .strict(),
          z.object({}).strict(),
        ]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { db, row, actor } = await authorize(
        ctx.tenantId,
        ctx.user.id,
        input
      );
      active(row);
      if (
        (input.kind === "OFFER" && actor !== "PUBLISHER") ||
        (input.kind === "ANSWER" && actor !== "VIEWER") ||
        (input.kind === "READY" && actor !== "VIEWER")
      )
        fail();
      if (
        input.kind === "OFFER" &&
        (!("type" in input.payload) || input.payload.type !== "offer")
      )
        fail();
      if (
        input.kind === "ANSWER" &&
        (!("type" in input.payload) || input.payload.type !== "answer")
      )
        fail();
      if (input.kind === "ICE" && !("candidate" in input.payload)) fail();
      // Serialize against revoke and the bounded queue to prevent post-revocation writes.
      await db.transaction(async tx => {
        const locked = await tx.execute(
          sql`SELECT status,session_expires_at FROM site_live_links WHERE tenant_id=${ctx.tenantId} AND id=${input.id} FOR UPDATE`
        );
        active(locked.rows[0] as unknown as Row);
        const count = await tx.execute(
          sql`SELECT count(*)::int AS n FROM site_live_signals WHERE tenant_id=${ctx.tenantId} AND link_id=${input.id}`
        );
        if (Number(count.rows[0].n) >= 2000)
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: "بلغت الجلسة حد تبادل الاتصال؛ أنشئ جلسة جديدة",
          });
        await tx.execute(
          sql`INSERT INTO site_live_signals(tenant_id,link_id,sender,kind,payload) VALUES(${ctx.tenantId},${input.id},${actor},${input.kind},${JSON.stringify(input.payload)}::jsonb)`
        );
      });
      return { accepted: true };
    }),
  signals: access
    .input(linkRef.extend({ after: z.number().int().nonnegative().default(0) }))
    .mutation(async ({ ctx, input }) => {
      const { db, row, actor } = await authorize(
        ctx.tenantId,
        ctx.user.id,
        input
      );
      active(row);
      const r = await db.execute(
        sql`SELECT id,kind,payload FROM site_live_signals WHERE tenant_id=${ctx.tenantId} AND link_id=${input.id} AND sender<>${actor} AND id>${input.after} AND expires_at>now() ORDER BY id LIMIT 100`
      );
      return r.rows as unknown as Array<{
        id: number;
        kind: "READY" | "OFFER" | "ANSWER" | "ICE";
        payload: Record<string, unknown>;
      }>;
    }),
});
