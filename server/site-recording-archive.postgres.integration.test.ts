import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";

const databaseUrl = process.env.DATABASE_URL ?? "";
const suite = databaseUrl.startsWith("postgres") ? describe : describe.skip;
const tenantA = `recording-archive-a-${randomUUID()}`;
const tenantB = `recording-archive-b-${randomUUID()}`;
const linkA = randomUUID();
const linkB = randomUUID();
const availableA = randomUUID();
const availableB = randomUUID();
const expiredA = randomUUID();

let db: NonNullable<Awaited<ReturnType<typeof import("./db").getDb>>>;
let callerA: ReturnType<
  typeof import("./routers/siteRecordingArchive").siteRecordingArchiveRouter.createCaller
>;
let callerB: typeof callerA;
const userIds = new Map<string, number>();
const siteIds = new Map<string, number>();

const context = (tenantId: string, tenantRole = "owner") =>
  ({
    user: {
      id: userIds.get(tenantId)!,
      tenantId,
      role: "admin",
      tenantRole,
      status: "active",
      openId: `recording-archive-${tenantId}`,
    },
  }) as never;

suite("tenant recording archive PostgreSQL acceptance", () => {
  beforeAll(async () => {
    const database = new URL(databaseUrl).pathname.replace(/^\//, "");
    if (database !== "hrb_test") {
      throw new Error("The exact hrb_test disposable database is required");
    }
    const { getDb } = await import("./db");
    db = (await getDb())!;

    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`
        INSERT INTO tenants(id,name,plan,is_active,settings)
        VALUES(${tenantId},${tenantId},'full_platform',true,
          '{"enterprise":{"enabledModules":["locations","monitoring"]}}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO tenant_registrations(
          tenant_id,legal_name,verification_status,verified_at,verified_by,evidence
        ) VALUES(${tenantId},${tenantId},'VERIFIED',now(),'recording-archive-test','{}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew)
        VALUES(${tenantId},'FULL_PLATFORM','ACTIVE',now(),false)
      `);
      await db.execute(sql`
        INSERT INTO legal_data_admissions(
          tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,
          retention_policy_version,incident_response_version,data_residency_reviewed,
          cross_border_processing,approved_by,approved_at,evidence
        ) VALUES(
          ${tenantId},'APPROVED','RECORDING_ARCHIVE_TEST','TEST','TEST','TEST','TEST',
          true,false,'recording-archive-test',now(),'{}'::jsonb
        )
      `);
      const user = await db.execute(sql`
        INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
        VALUES(
          ${`recording-archive-${tenantId}`},
          'Recording Archive Test Admin','test','admin',${tenantId},'active'
        )
        RETURNING id
      `);
      userIds.set(tenantId, Number(user.rows[0].id));
      await db.execute(sql`
        INSERT INTO tenant_memberships(user_open_id,tenant_id,tenant_role,status)
        VALUES(${`recording-archive-${tenantId}`},${tenantId},'owner','active')
      `);
    }

    const { siteOperationsRouter } = await import("./routers/siteOperations");
    for (const [tenantId, code] of [
      [tenantA, "ARCHIVE-A"],
      [tenantB, "ARCHIVE-B"],
    ] as const) {
      const site = await siteOperationsRouter
        .createCaller(context(tenantId))
        .saveSite({
          code,
          name: `Synthetic recording site ${code}`,
          profile: { type: "branch" },
        });
      siteIds.set(tenantId, site.id);
    }

    await db.execute(sql`
      INSERT INTO site_live_links(
        id,tenant_id,branch_id,name,source_kind,created_by,invite_hash,status,
        allow_recording,invite_expires_at,session_expires_at
      ) VALUES(
        ${linkA}::uuid,${tenantA},${siteIds.get(tenantA)!},'Archive A',
        'BROWSER_CAMERA',${userIds.get(tenantA)!},${"a".repeat(64)},'ACTIVE',
        true,now()+interval '15 minutes',now()+interval '8 hours'
      )
    `);
    await db.execute(sql`
      INSERT INTO site_live_links(
        id,tenant_id,branch_id,name,source_kind,created_by,invite_hash,status,
        allow_recording,invite_expires_at,session_expires_at
      ) VALUES(
        ${linkB}::uuid,${tenantB},${siteIds.get(tenantB)!},'Archive B',
        'BROWSER_CAMERA',${userIds.get(tenantB)!},${"b".repeat(64)},'ACTIVE',
        true,now()+interval '15 minutes',now()+interval '8 hours'
      )
    `);

    const insertRecording = async (
      id: string,
      tenantId: string,
      link: string,
      expired: boolean,
    ) => {
      await db.execute(sql`
        INSERT INTO site_live_recordings(
          id,tenant_id,link_id,branch_id,recorded_by,storage_key,content_type,
          declared_size_bytes,duration_seconds,retention_days,status,verified_at,
          created_at,retention_expires_at
        ) VALUES(
          ${id}::uuid,${tenantId},${link}::uuid,${siteIds.get(tenantId)!},
          ${userIds.get(tenantId)!},
          ${`tenants/${tenantId}/site-recordings/${link}/${id}.webm`},
          'video/webm',4096,12,7,'AVAILABLE',now(),
          ${expired ? sql`now()-interval '8 days'` : sql`now()`},
          ${expired ? sql`now()-interval '1 day'` : sql`now()+interval '7 days'`}
        )
      `);
    };
    await insertRecording(availableA, tenantA, linkA, false);
    await insertRecording(expiredA, tenantA, linkA, true);
    await insertRecording(availableB, tenantB, linkB, false);

    const { siteRecordingArchiveRouter } =
      await import("./routers/siteRecordingArchive");
    callerA = siteRecordingArchiveRouter.createCaller(context(tenantA));
    callerB = siteRecordingArchiveRouter.createCaller(context(tenantB));
  });

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`DELETE FROM site_live_recordings WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM site_live_signals WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM site_live_links WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM branches WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM business_onboarding_audit_log WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_memberships WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM users WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${tenantId}`);
    }
  });

  it("reopens positive A/B archives while hiding expired and cross-tenant rows", async () => {
    const rowsA = await callerA.list({ linkId: linkA });
    const rowsB = await callerB.list({ linkId: linkB });
    expect(rowsA).toHaveLength(1);
    expect(rowsB).toHaveLength(1);
    expect(rowsA[0]).toMatchObject({
      id: availableA,
      linkId: linkA,
      siteId: siteIds.get(tenantA),
      contentType: "video/webm",
      durationSeconds: 12,
      retentionDays: 7,
    });
    expect(rowsB[0]).toMatchObject({ id: availableB, linkId: linkB });
    expect(rowsA.some(row => String(row.id) === expiredA)).toBe(false);
    expect(rowsA.some(row => String(row.id) === availableB)).toBe(false);

    const { siteRecordingArchiveRouter } =
      await import("./routers/siteRecordingArchive");
    const reopened = await siteRecordingArchiveRouter
      .createCaller(context(tenantA))
      .list({ linkId: linkA });
    expect(reopened).toEqual(rowsA);
  });

  it("rejects archive mutation after a tenant-admin downgrade despite stale caller claims", async () => {
    await db.execute(sql`
      UPDATE tenant_memberships
      SET tenant_role='member',updated_at=now()
      WHERE tenant_id=${tenantA}
        AND user_open_id=${`recording-archive-${tenantA}`}
    `);
    try {
      await expect(
        callerA.prepare({
          linkId: linkA,
          contentType: "video/webm",
          contentLength: 4096,
          durationSeconds: 12,
          retentionDays: 7,
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      const uploads = await db.execute(sql`
        SELECT count(*)::int AS count
        FROM site_live_recordings
        WHERE tenant_id=${tenantA} AND status='UPLOADING'
      `);
      expect(Number(uploads.rows[0]?.count ?? -1)).toBe(0);
    } finally {
      await db.execute(sql`
        UPDATE tenant_memberships
        SET tenant_role='owner',updated_at=now()
        WHERE tenant_id=${tenantA}
          AND user_open_id=${`recording-archive-${tenantA}`}
      `);
    }
  });

  it("rejects cross-tenant link and storage-key scope at the database boundary", async () => {
    await expect(
      db.execute(sql`
        INSERT INTO site_live_recordings(
          id,tenant_id,link_id,branch_id,recorded_by,storage_key,content_type,
          declared_size_bytes,duration_seconds,retention_days,status,verified_at,
          retention_expires_at
        ) VALUES(
          ${randomUUID()}::uuid,${tenantA},${linkB}::uuid,
          ${siteIds.get(tenantA)!},${userIds.get(tenantA)!},
          ${`tenants/${tenantA}/site-recordings/cross.webm`},
          'video/webm',1024,10,7,'AVAILABLE',now(),now()+interval '7 days'
        )
      `),
    ).rejects.toThrow();

    await expect(
      db.execute(sql`
        INSERT INTO site_live_recordings(
          id,tenant_id,link_id,branch_id,recorded_by,storage_key,content_type,
          declared_size_bytes,duration_seconds,retention_days,status,verified_at,
          retention_expires_at
        ) VALUES(
          ${randomUUID()}::uuid,${tenantA},${linkA}::uuid,
          ${siteIds.get(tenantA)!},${userIds.get(tenantA)!},
          ${`tenants/${tenantB}/site-recordings/wrong.webm`},
          'video/webm',1024,10,7,'AVAILABLE',now(),now()+interval '7 days'
        )
      `),
    ).rejects.toThrow();
  });

  it("enforces bounded media, retention and lifecycle states", async () => {
    const base = randomUUID();
    await expect(
      db.execute(sql`
        INSERT INTO site_live_recordings(
          id,tenant_id,link_id,branch_id,recorded_by,storage_key,content_type,
          declared_size_bytes,duration_seconds,retention_days,status,
          retention_expires_at
        ) VALUES(
          ${base}::uuid,${tenantA},${linkA}::uuid,${siteIds.get(tenantA)!},
          ${userIds.get(tenantA)!},
          ${`tenants/${tenantA}/site-recordings/${base}.webm`},
          'video/webm',1024,10,7,'AVAILABLE',now()+interval '7 days'
        )
      `),
    ).rejects.toThrow();

    await expect(
      db.execute(sql`
        INSERT INTO site_live_recordings(
          id,tenant_id,link_id,branch_id,recorded_by,storage_key,content_type,
          declared_size_bytes,duration_seconds,retention_days,status,verified_at,
          retention_expires_at
        ) VALUES(
          ${randomUUID()}::uuid,${tenantA},${linkA}::uuid,
          ${siteIds.get(tenantA)!},${userIds.get(tenantA)!},
          ${`tenants/${tenantA}/site-recordings/oversized.webm`},
          'video/webm',536870913,901,31,'AVAILABLE',now(),now()+interval '31 days'
        )
      `),
    ).rejects.toThrow();
  });
});
