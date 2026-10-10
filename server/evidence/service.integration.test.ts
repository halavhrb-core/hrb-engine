import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

const state=vi.hoisted(()=>({db:null as any,blocked:false}));
vi.mock('../db',()=>({getDb:async()=>state.db}));
vi.mock('../_core/legalDataAdmission',()=>({assertLegalDataAdmission:async()=>{
  if(state.blocked) throw new Error('ADMISSION_CLOSED');
}}));
import { ingestSensorObservation, enqueueProvenTask, runEvidenceTaskBatch } from './service';
const suite=process.env.DATABASE_URL ? describe : describe.skip;

suite('evidence worker real PostgreSQL, disposable schema only',()=>{
  const schema=`hrb_ev_test_${randomUUID().replaceAll('-','')}`;
  const device=randomUUID(); const otherDevice=randomUUID();
  const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,options:`-c search_path=${schema}`});
  const control=new pg.Pool({connectionString:process.env.DATABASE_URL});
  let readingProof='';
  beforeAll(async()=>{
    const target=new URL(process.env.DATABASE_URL!);
    if(!['127.0.0.1','localhost'].includes(target.hostname) || !/test/i.test(target.pathname))
      throw new Error('DISPOSABLE_LOCAL_TEST_DATABASE_REQUIRED');
    await control.query(`CREATE SCHEMA ${schema}`);
    // Only dependency fixtures: the migration and service under test are real source.
    await pool.query(`CREATE TABLE tenants(id varchar(64) PRIMARY KEY);
      CREATE TABLE users(id integer PRIMARY KEY);
      CREATE TABLE branches(tenant_id varchar(64),id integer,is_active boolean,UNIQUE(tenant_id,id));
      CREATE TABLE tenant_devices(tenant_id varchar(64),id uuid,branch_id integer,device_type text,archived_at timestamptz,UNIQUE(tenant_id,id));
      CREATE TABLE trust_ledger_entries(entry_id uuid PRIMARY KEY,tenant_id varchar(64),chain_id uuid,sequence_no integer,
        subject_type text,subject_id text,event_type text,actor_kind text,actor_id text,data_classification text,
        source_refs jsonb,payload_sha256 text,previous_entry_hash text,entry_hash text,created_at timestamptz DEFAULT now(),
        UNIQUE(tenant_id,chain_id,sequence_no));
      CREATE TABLE capability_tasks(task_id uuid PRIMARY KEY,tenant_id varchar(64),event text,entity_ref text,dedupe_key text,
        title text,priority text,action_target text,due_at timestamptz,created_by integer,status text DEFAULT 'PENDING');
      CREATE UNIQUE INDEX fixture_active_dedupe ON capability_tasks(tenant_id,dedupe_key) WHERE status IN ('PENDING','IN_PROGRESS');
      INSERT INTO tenants VALUES('A'),('B'); INSERT INTO users VALUES(1);
      INSERT INTO branches VALUES('A',1,true),('B',1,true);`);
    await pool.query(`INSERT INTO tenant_devices VALUES('A',$1,1,'SENSOR',NULL),('B',$2,1,'SENSOR',NULL)`,[device,otherDevice]);
    await pool.query(readFileSync(new URL('../../drizzle/0068_evidence_sensor_automation.sql',import.meta.url),'utf8'));
    await pool.query(`INSERT INTO hrb_sensor_policies(tenant_id,device_id,asset_ref,metric,live_seconds,unknown_seconds,
      max_gap_seconds,breach_seconds,upper_limit,created_by) VALUES('A',$1,'cold1','temp_c',600,3600,300,900,8,1)`,[device]);
    state.db=drizzle(pool);
  });
  afterAll(async()=>{state.db=null;await pool.end();await control.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await control.end();});
  const sample=(id:string,minutes:number,value=9)=>({deviceId:device,metric:'temp_c',externalEventId:id,
    observedAt:new Date(Date.now()-minutes*60000).toISOString(),value});
  it('persists proof + reading, exact replay is idempotent and changed replay fails',async()=>{
    const s=sample('first',0);
    const first=await ingestSensorObservation('A',1,s);readingProof=first.proofEntryId;
    expect(first.duplicate).toBe(false);
    expect((await ingestSensorObservation('A',1,s)).readingId).toBe(first.readingId);
    await expect(ingestSensorObservation('A',1,{...s,value:10})).rejects.toThrow('SENSOR_EVENT_REPLAY_CONFLICT');
    expect(Number((await pool.query(`SELECT count(*) FROM hrb_sensor_readings`)).rows[0].count)).toBe(1);
  });
  it('rejects cross-tenant device and cross-tenant proof access',async()=>{
    await expect(ingestSensorObservation('B',1,sample('cross',0))).rejects.toThrow('SENSOR_POLICY_NOT_ACTIVE');
    await expect(enqueueProvenTask('B',1,{proofEntryId:readingProof,event:'SLA_BREACH',entityRef:'cold1'})).rejects.toThrow('SCOPED_FRESH_EVIDENCE_REQUIRED');
    await expect(pool.query(`INSERT INTO hrb_evidence_jobs(job_id,tenant_id,proof_entry_id,event,entity_ref,created_by)
      VALUES($1,'B',$2,'SLA_BREACH','cold1',1)`,[randomUUID(),readingProof])).rejects.toMatchObject({code:'23503'});
  });
  it('rejects mutations including truncate and preserves evidence',async()=>{
    await expect(pool.query(`UPDATE hrb_sensor_readings SET value=0`)).rejects.toThrow('HRB_EVIDENCE_APPEND_ONLY');
    await expect(pool.query(`DELETE FROM hrb_sensor_readings`)).rejects.toThrow('HRB_EVIDENCE_APPEND_ONLY');
    await expect(pool.query(`TRUNCATE hrb_sensor_readings`)).rejects.toThrow('HRB_EVIDENCE_APPEND_ONLY');
  });
  it('checks admission at ingestion and at worker execution without losing pending jobs',async()=>{
    await enqueueProvenTask('A',1,{proofEntryId:readingProof,event:'SLA_BREACH',entityRef:'cold1'});
    state.blocked=true;
    await expect(ingestSensorObservation('A',1,sample('blocked',0))).rejects.toThrow('ADMISSION_CLOSED');
    expect(await runEvidenceTaskBatch()).toBe(0);
    state.blocked=false;
    await pool.query(`UPDATE hrb_evidence_jobs SET next_attempt_at=now() WHERE state='PENDING'`);
    expect(await runEvidenceTaskBatch()).toBe(1);
    expect(await runEvidenceTaskBatch()).toBe(0);
    const r=await pool.query(`SELECT j.state,j.task_id,t.event FROM hrb_evidence_jobs j
      JOIN capability_tasks t ON t.tenant_id=j.tenant_id AND t.task_id=j.task_id`);
    expect(r.rows).toHaveLength(1);expect(r.rows[0].state).toBe('COMPLETED');expect(r.rows[0].event).toBe('SLA_BREACH');
  });
  it('rolls back the task and receipt together and succeeds on retry',async()=>{
    await enqueueProvenTask('A',1,{proofEntryId:readingProof,event:'LOW_STOCK',entityRef:'cold1'});
    await pool.query(`CREATE FUNCTION reject_job_completion() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'TEST_COMMIT_FAILURE'; END $$;
      CREATE TRIGGER fixture_fail BEFORE UPDATE ON hrb_evidence_jobs FOR EACH ROW
        WHEN(NEW.state='COMPLETED') EXECUTE FUNCTION reject_job_completion();`);
    expect(await runEvidenceTaskBatch()).toBe(0);
    expect((await pool.query(`SELECT count(*) FROM capability_tasks WHERE event='LOW_STOCK'`)).rows[0].count).toBe('0');
    await pool.query(`DROP TRIGGER fixture_fail ON hrb_evidence_jobs`);
    await pool.query(`UPDATE hrb_evidence_jobs SET next_attempt_at=now() WHERE state='PENDING'`);
    expect(await runEvidenceTaskBatch()).toBe(1);
  });
  it('serializes concurrent replay and workers without duplicate effects',async()=>{
    const s=sample('concurrent',0);
    const receipts=await Promise.all(Array.from({length:8},()=>ingestSensorObservation('A',1,s)));
    expect(new Set(receipts.map(r=>r.readingId)).size).toBe(1);
    await enqueueProvenTask('A',1,{proofEntryId:readingProof,event:'DOCUMENT_EXPIRING',entityRef:'cold1'});
    await Promise.all(Array.from({length:4},()=>runEvidenceTaskBatch()));
    expect((await pool.query(`SELECT count(*) FROM capability_tasks WHERE event='DOCUMENT_EXPIRING'`)).rows[0].count).toBe('1');
  });
  it('creates one proven breach episode, suppresses repeat alerts and records actual recovery',async()=>{
    const anchor=Date.now();
    for(const minutes of [15,10,5,0]) await ingestSensorObservation('A',1,{
      ...sample(`coverage-${minutes}`,minutes),observedAt:new Date(anchor-minutes*60000).toISOString()});
    const first=await pool.query(`SELECT proof_entry_id FROM hrb_sensor_breach_episodes WHERE recovered_at IS NULL`);
    expect(first.rows).toHaveLength(1);
    await ingestSensorObservation('A',1,sample('repeat-hot',0));
    expect((await pool.query(`SELECT count(*) FROM hrb_sensor_breach_episodes`)).rows[0].count).toBe('1');
    await ingestSensorObservation('A',1,sample('recovery',0,7));
    expect((await pool.query(`SELECT count(*) FROM hrb_sensor_breach_episodes WHERE recovered_at IS NULL`)).rows[0].count).toBe('0');
    expect((await pool.query(`SELECT count(*) FROM trust_ledger_entries WHERE event_type='SENSOR_RECOVERY'`)).rows[0].count).toBe('1');
  });
});
