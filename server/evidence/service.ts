import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { appendTrustLedgerEntry, sha256 } from "../_core/trustLedger";
import { assertLegalDataAdmission } from "../_core/legalDataAdmission";
import { compileTaskBlueprint, type AutomationEvent } from "../capabilities/dynamicCapabilityKernel";
import { continuousBreach, freshness, type SensorPolicy, type Sample } from "./policy";

async function database() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return db;
}
type Db = Awaited<ReturnType<typeof database>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type SensorInput = { deviceId: string; metric: string; externalEventId: string;
  observedAt: string; value: number; batteryPct?: number };
type PolicyRow = { asset_ref: string; live_seconds: number; unknown_seconds: number;
  max_gap_seconds: number; breach_seconds: number; upper_limit: number | null; lower_limit: number | null };
function policy(row: PolicyRow): SensorPolicy {
  return { liveSeconds: row.live_seconds, unknownSeconds: row.unknown_seconds,
    maxGapSeconds: row.max_gap_seconds, breachSeconds: row.breach_seconds,
    upperLimit: row.upper_limit, lowerLimit: row.lower_limit };
}
async function queue(tx: Tx, tenantId: string, actorId: number, proofId: string,
  event: AutomationEvent, entityRef: string) {
  await tx.execute(sql`INSERT INTO hrb_evidence_jobs(job_id,tenant_id,proof_entry_id,event,entity_ref,created_by)
    VALUES(${randomUUID()},${tenantId},${proofId},${event},${entityRef},${actorId})
    ON CONFLICT(tenant_id,proof_entry_id,event) DO NOTHING`);
}

/** Authenticated observation, not a claim that the physical sensor digitally signed it.
 * The MQTT/device adapter must call this only after authenticating a tenant-bound device.
 * The user-facing API currently records the source as USER, explicitly.
 */
export async function ingestSensorObservation(tenantId: string, actorId: number, input: SensorInput) {
  await assertLegalDataAdmission(tenantId);
  const now = new Date();
  const stamp = Date.parse(input.observedAt);
  if (!Number.isFinite(stamp) || stamp > now.getTime() || stamp < now.getTime() - 7 * 86400000 ||
      !Number.isFinite(input.value) || (input.batteryPct !== undefined &&
      (!Number.isFinite(input.batteryPct) || input.batteryPct < 0 || input.batteryPct > 100))) {
    throw new Error("INVALID_SENSOR_OBSERVATION");
  }
  if (!['temp_c','rh_pct','co2_ppm','weight_kg'].includes(input.metric) ||
      (input.metric==='temp_c' && input.value < -273.15) ||
      (input.metric==='rh_pct' && (input.value < 0 || input.value > 100)) ||
      (['co2_ppm','weight_kg'].includes(input.metric) && input.value < 0)) {
    throw new Error("SENSOR_UNIT_RANGE_INVALID");
  }
  // One canonical payload for both replays and evidence; transport ordering is irrelevant.
  const payload = { ...input, observedAt: new Date(stamp).toISOString(), batteryPct: input.batteryPct ?? null };
  const digest = sha256(payload);
  const db = await database();
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${JSON.stringify([tenantId,input.deviceId,input.metric])}))`);
    const pr = await tx.execute(sql`SELECT p.* FROM hrb_sensor_policies p
      JOIN tenant_devices d ON d.tenant_id=p.tenant_id AND d.id=p.device_id
      JOIN branches b ON b.tenant_id=d.tenant_id AND b.id=d.branch_id
      WHERE p.tenant_id=${tenantId} AND p.device_id=${input.deviceId}::uuid AND p.metric=${input.metric}
        AND p.enabled=true AND d.archived_at IS NULL AND d.device_type IN ('SENSOR','IOT') AND b.is_active=true FOR SHARE OF p,d,b`);
    const row = pr.rows[0] as PolicyRow | undefined;
    if (!row) throw new Error("SENSOR_POLICY_NOT_ACTIVE");
    const p = policy(row);
    const previous = await tx.execute(sql`SELECT reading_id,proof_entry_id,payload_sha256 FROM hrb_sensor_readings
      WHERE tenant_id=${tenantId} AND device_id=${input.deviceId}::uuid AND metric=${input.metric}
        AND external_event_id=${input.externalEventId}`);
    if (previous.rows[0]) {
      if (previous.rows[0].payload_sha256 !== digest) throw new Error("SENSOR_EVENT_REPLAY_CONFLICT");
      return { readingId: String(previous.rows[0].reading_id), proofEntryId: String(previous.rows[0].proof_entry_id),
        duplicate: true, source: "AUTHENTICATED_USER_OBSERVATION" as const };
    }
    const readingId = randomUUID();
    const proof = await appendTrustLedgerEntry(tx, {
      tenantId, chainId: input.deviceId, subjectType: "sensor_observation", subjectId: row.asset_ref,
      eventType: "SENSOR_READING", actorKind: "USER", actorId: String(actorId),
      dataClassification: "INTERNAL_SANITIZED", sourceRefs: [{ readingId }],
      payload: { ...payload, assetRef: row.asset_ref, policy: p, receivedAt: now.toISOString(),
        source: "AUTHENTICATED_USER_OBSERVATION" },
    });
    await tx.execute(sql`INSERT INTO hrb_sensor_readings
      (reading_id,tenant_id,device_id,metric,external_event_id,asset_ref,observed_at,value,battery_pct,proof_entry_id,payload_sha256)
      VALUES(${readingId},${tenantId},${input.deviceId},${input.metric},${input.externalEventId},${row.asset_ref},
        ${payload.observedAt}::timestamptz,${input.value},${input.batteryPct ?? null},${proof.entryId},${digest})`);
    // Offline history is kept as history; only a current sample can drive live decisions.
    if (freshness(payload.observedAt, p, now) === "LIVE") {
      const result = await tx.execute(sql`SELECT reading_id AS id,observed_at AS time,value
        FROM hrb_sensor_readings WHERE tenant_id=${tenantId} AND device_id=${input.deviceId}::uuid AND metric=${input.metric}
          AND observed_at>=${new Date(now.getTime()-(p.breachSeconds+p.maxGapSeconds)*1000).toISOString()}::timestamptz
          AND observed_at<=${now.toISOString()}::timestamptz ORDER BY observed_at ASC,received_at ASC,reading_id ASC LIMIT 10001`);
      if (result.rows.length > 10000) throw new Error("SENSOR_WINDOW_TOO_LARGE");
      const samples: Sample[] = result.rows.map(r => ({ id: String(r.id), time: new Date(r.time as string).toISOString(), value: Number(r.value) }));
      const breach = continuousBreach(samples, p, now);
      const active = await tx.execute(sql`SELECT proof_entry_id FROM hrb_sensor_breach_episodes
        WHERE tenant_id=${tenantId} AND device_id=${input.deviceId}::uuid AND metric=${input.metric} AND recovered_at IS NULL`);
      if (breach && !active.rows[0]) {
        const receipt = await appendTrustLedgerEntry(tx, {
          tenantId, chainId: input.deviceId, subjectType: "sensor_breach", subjectId: row.asset_ref,
          eventType: "SENSOR_CONTINUOUS_BREACH", actorKind: "SYSTEM", actorId: "hrb-evidence-policy-v1",
          dataClassification: "INTERNAL_SANITIZED", sourceRefs: breach.evidenceIds.map(id => ({ readingId: id })),
          payload: { ...breach, metric: input.metric, deviceId: input.deviceId, policy: p },
        });
        await tx.execute(sql`INSERT INTO hrb_sensor_breach_episodes(tenant_id,device_id,metric,proof_entry_id)
          VALUES(${tenantId},${input.deviceId},${input.metric},${receipt.entryId})`);
        await queue(tx, tenantId, actorId, receipt.entryId, "SLA_BREACH", row.asset_ref);
      } else if (!breach && active.rows[0]) {
        // A gap is UNKNOWN, not recovery. Recovery needs the latest current sample in range.
        const latest = samples.at(-1);
        const inRange = latest && (p.upperLimit === null || latest.value <= p.upperLimit) &&
          (p.lowerLimit === null || latest.value >= p.lowerLimit) && freshness(latest.time,p,now)==="LIVE";
        if (inRange) {
          await appendTrustLedgerEntry(tx, { tenantId, chainId: input.deviceId, subjectType: "sensor_breach",
            subjectId: row.asset_ref, eventType: "SENSOR_RECOVERY", actorKind: "SYSTEM", actorId: "hrb-evidence-policy-v1",
            dataClassification: "INTERNAL_SANITIZED", sourceRefs: [{ readingId: latest.id, episodeProofId: active.rows[0].proof_entry_id }],
            payload: { observedAt: latest.time, value: latest.value, metric: input.metric } });
          await tx.execute(sql`UPDATE hrb_sensor_breach_episodes SET recovered_at=now()
            WHERE tenant_id=${tenantId} AND device_id=${input.deviceId}::uuid AND metric=${input.metric} AND recovered_at IS NULL`);
        }
      }
    }
    return { readingId, proofEntryId: proof.entryId, duplicate: false, source: "AUTHENTICATED_USER_OBSERVATION" as const };
  });
}

export async function enqueueProvenTask(tenantId: string, actorId: number, input: {
  proofEntryId: string; event: AutomationEvent; entityRef: string }) {
  await assertLegalDataAdmission(tenantId);
  const db = await database();
  return db.transaction(async tx => {
    const result = await tx.execute(sql`SELECT entry_id FROM trust_ledger_entries
      WHERE tenant_id=${tenantId} AND entry_id=${input.proofEntryId}::uuid
        AND subject_id=${input.entityRef} AND source_refs<>'[]'::jsonb
        AND created_at>=now()-interval '1 day'`);
    if (!result.rows[0]) throw new Error("SCOPED_FRESH_EVIDENCE_REQUIRED");
    await queue(tx,tenantId,actorId,input.proofEntryId,input.event,input.entityRef);
    return { queued: true, executed: false };
  });
}

/** Transactions own both the task effect and the receipt. A crash before commit
 * rolls both back; restart retries the durable job. No external I/O in this transaction.
 */
export async function runEvidenceTaskBatch(limit = 20): Promise<number> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error("INVALID_BATCH_SIZE");
  const db = await database();
  let count = 0;
  // Per-job transaction means one failed tenant cannot roll back other completed jobs.
  const candidates = await db.execute(sql`SELECT job_id,tenant_id FROM hrb_evidence_jobs
    WHERE state='PENDING' AND next_attempt_at<=now() ORDER BY next_attempt_at,created_at LIMIT ${limit}`);
  for (const candidate of candidates.rows) {
    try {
      await assertLegalDataAdmission(String(candidate.tenant_id));
      const didRun = await db.transaction(async tx => {
        const selected = await tx.execute(sql`SELECT j.* FROM hrb_evidence_jobs j
          WHERE j.job_id=${candidate.job_id}::uuid AND j.tenant_id=${candidate.tenant_id} AND j.state='PENDING'
            AND j.next_attempt_at<=now() FOR UPDATE SKIP LOCKED`);
        const j = selected.rows[0];
        if (!j) return false;
        const plan = compileTaskBlueprint({ tenantId: String(j.tenant_id), event: j.event as AutomationEvent, entityRef: String(j.entity_ref) });
        const effect = await tx.execute(sql`INSERT INTO capability_tasks
          (task_id,tenant_id,event,entity_ref,dedupe_key,title,priority,action_target,due_at,created_by)
          VALUES(${randomUUID()},${plan.tenantId},${plan.event},${plan.entityRef},${plan.dedupeKey},${plan.title},${plan.priority},
            ${plan.actionTarget},${plan.dueAt}::timestamptz,${Number(j.created_by)})
          ON CONFLICT(tenant_id,dedupe_key) WHERE status IN ('PENDING','IN_PROGRESS')
          DO UPDATE SET due_at=LEAST(capability_tasks.due_at,EXCLUDED.due_at)
          RETURNING task_id`);
        await appendTrustLedgerEntry(tx, { tenantId: plan.tenantId, chainId: String(j.proof_entry_id),
          subjectType: "capability_task", subjectId: String(effect.rows[0].task_id), eventType: "EVIDENCE_TASK_CREATED",
          actorKind: "SYSTEM", actorId: "hrb-evidence-worker-v1", dataClassification: "INTERNAL_SANITIZED",
          sourceRefs: [{ proofEntryId: j.proof_entry_id, jobId: j.job_id }], payload: { event: plan.event, entityRef: plan.entityRef } });
        await tx.execute(sql`UPDATE hrb_evidence_jobs SET state='COMPLETED',task_id=${effect.rows[0].task_id}::uuid,completed_at=now(),last_failure_code=NULL
          WHERE tenant_id=${plan.tenantId} AND job_id=${j.job_id}::uuid`);
        return true;
      });
      if (didRun) count++;
    } catch {
      // Do not expose source/SQL/secrets. Failed jobs stay pending, visibly retriable.
      await db.execute(sql`UPDATE hrb_evidence_jobs SET attempt_count=attempt_count+1,
        next_attempt_at=now()+make_interval(secs=>LEAST(3600,30*power(2,LEAST(attempt_count,7)))::double precision),
        last_failure_code='ADMISSION_OR_EXECUTION_FAILED'
        WHERE tenant_id=${candidate.tenant_id} AND job_id=${candidate.job_id}::uuid AND state='PENDING'`);
      console.error("[HRB evidence worker] job blocked or failed; pending retained");
    }
  }
  return count;
}
