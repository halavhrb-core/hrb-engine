import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = path => fs.readFileSync(path, "utf8");

const migration = read("drizzle/0074_smart_capture_multipart_uploads.sql");
const storage = read("server/storage.ts");
const service = read("server/smartCaptureMultipartUpload.ts");
const multipartTtl = read("server/smartCaptureMultipartTtl.ts");
const storageKey = read("server/smartCaptureMultipartStorageKey.ts");
const storageKeyTest = read("scripts/verify-smart-capture-multipart-storage-key.test.mjs");
const router = read("server/routers/smartCaptureSpatial.ts");
const client = read("client/src/lib/resumableMultipartUpload.ts");
const fingerprint = read("client/src/lib/uploadFileFingerprint.ts");
const page = read("client/src/pages/SmartCapturePage.tsx");
const workflow = read(".github/workflows/hrb-canonical-ci.yml");
const postgresSuite = read("server/smart-capture-multipart.postgres.integration.test.ts");
const schema = read("scripts/assert-latest-canonical-schema.sh");
const deploy = read("scripts/deploy-canonical-safe.sh");

test("migration binds upload sessions to tenant capture sessions", () => {
  assert.match(migration, /FOREIGN KEY \(tenant_id, capture_session_id\)/);
  assert.match(migration, /storage_key LIKE 'tenants\/' \|\| tenant_id/);
  assert.match(migration, /smart_capture_upload_sessions_active_task_uq/);
});

test("session lifecycle is durable, expiring and terminal-state constrained", () => {
  for (const state of ["FINALIZING", "COMPLETED", "ABORTED", "EXPIRED"]) {
    assert.match(migration, new RegExp(`'${state}'`));
  }
  assert.match(migration, /smart_capture_upload_sessions_lifecycle_ck/);
  assert.match(migration, /expires_at > created_at/);
});

test("storage uses native S3-compatible multipart operations", () => {
  for (const command of [
    "CreateMultipartUploadCommand",
    "UploadPartCommand",
    "ListPartsCommand",
    "CompleteMultipartUploadCommand",
    "AbortMultipartUploadCommand",
  ]) {
    assert.match(storage, new RegExp(command));
  }
});

test("part write URLs cannot outlive the durable upload session", () => {
  assert.match(storage, /expiresInSeconds\?: number/);
  assert.match(storage, /expiresIn: expiresInSeconds/);
  assert.match(service, /smartCaptureMultipartPartUrlTtlSeconds/);
  assert.match(multipartTtl, /Math\.floor/);
  assert.match(multipartTtl, /SMART_CAPTURE_MULTIPART_PART_URL_MAX_SECONDS/);
  assert.match(service, /signed\.expiresInSeconds > expiresInSeconds/);
  assert.match(service, /SMART_CAPTURE_UPLOAD_PART_URL_TTL_INVALID/);
  assert.match(
    postgresSuite,
    /never signs a part beyond the remaining server-side session lifetime/,
  );
});

test("each multipart session owns a distinct object key before provider creation", () => {
  assert.ok(storageKey.includes("/${input.uploadSessionId}.${input.extension}"));
  assert.ok(storageKeyTest.includes("successive sessions for the same task cannot reuse an existing object key"));
  assert.ok(service.includes("buildSmartCaptureMultipartStorageKey"));
  const idIndex = service.indexOf("const uploadSessionId = crypto.randomUUID()");
  const keyIndex = service.indexOf("const storageKey = buildSmartCaptureMultipartStorageKey");
  const beginIndex = service.indexOf("const created = await storage.begin");
  assert.ok(idIndex >= 0 && idIndex < keyIndex && keyIndex < beginIndex);
  assert.ok(service.includes("uploadSessionId,\n      extension,"));
  assert.ok(!service.includes("/zones/${input.zoneId}/${task.task_key}.${extension}"));
});

test("server enforces tenant, actor, task, expiry and bounded image size", () => {
  assert.match(service, /created_by_user_id = \$\{input\.userId\}/);
  assert.match(service, /tenant_id = \$\{input\.tenantId\}/);
  assert.match(service, /SMART_CAPTURE_MULTIPART_MAX_BYTES/);
  assert.match(service, /SMART_CAPTURE_UPLOAD_SESSION_EXPIRED/);
  assert.match(service, /SMART_CAPTURE_TASK_NOT_FOUND/);
  assert.match(service, /FOR UPDATE SKIP LOCKED/);
  assert.match(service, /cleanupExpired/);
  assert.match(service, /SMART_CAPTURE_UPLOAD_ACTIVE_REQUIRES_CHECKPOINT_RESUME/);
});

test("resume trusts storage part inventory and validates every observed part", () => {
  assert.match(service, /listParts/);
  assert.match(service, /validateObservedParts/);
  assert.match(service, /SMART_CAPTURE_UPLOAD_PART_MANIFEST_INVALID/);
});

test("finalization is one-winner and verifies final object type and exact size", () => {
  assert.match(service, /SET status = 'FINALIZING'/);
  assert.match(service, /AND status IN \('CREATED', 'UPLOADING'\)/);
  assert.match(service, /sizeToleranceBytes: 0/);
  assert.match(service, /SMART_CAPTURE_UPLOAD_FINALIZE_CONFLICT/);
});

test("stale finalization recovers provider success without reuploading parts", () => {
  assert.match(service, /SMART_CAPTURE_MULTIPART_FINALIZE_RECOVERY_SECONDS/);
  assert.match(service, /SMART_CAPTURE_UPLOAD_FINALIZE_IN_PROGRESS/);
  assert.match(service, /finishFinalizing/);
  assert.match(service, /Some S3-compatible providers may commit the object/);
  assert.match(client, /state\.status === "COMPLETED"/);
});

test("expired finalization is reconciled instead of blindly expired", () => {
  assert.match(
    service,
    /const EXPIRABLE_STATUSES = \["CREATED", "UPLOADING", "ABORTING"\]/,
  );
  assert.doesNotMatch(
    service,
    /status IN \('CREATED', 'UPLOADING', 'FINALIZING', 'ABORTING'\)/,
  );
  assert.match(
    service,
    /status IN \('CREATED', 'UPLOADING', 'FINALIZING'\)/,
  );
  assert.match(service, /OR status = 'FINALIZING'/);
  assert.match(postgresSuite, /expired FINALIZING session/);
  assert.match(postgresSuite, /expires_at = now\(\) - interval '1 second'/);
});

test("checkpoint identity includes a SHA-256 digest of the selected file bytes", () => {
  assert.match(fingerprint, /crypto\.subtle\.digest\("SHA-256", bytes\)/);
  assert.match(fingerprint, /file\.slice\(0, file\.size, file\.type\)\.arrayBuffer\(\)/);
  assert.match(fingerprint, /digestHex/);
  assert.match(client, /await fingerprintUploadFile\(options\.file\)/);
  assert.match(client, /version: 2/);
  assert.doesNotMatch(client, /\[file\.name, file\.type, file\.size, file\.lastModified\]\.join/);
});

test("begin cannot silently resume an upload by mutable metadata alone", () => {
  assert.match(service, /SMART_CAPTURE_UPLOAD_ACTIVE_REQUIRES_CHECKPOINT_RESUME/);
  assert.match(service, /Only the actor-bound resume route with the opaque session id may resume/);
  assert.doesNotMatch(
    service,
    /Number\(active\.created_by_user_id\) === input\.userId[\s\S]{0,500}return resume/,
  );
  assert.match(
    postgresSuite,
    /requires the opaque checkpoint id instead of implicitly resuming by mutable metadata/,
  );
});

test("client persists a fingerprinted checkpoint and skips completed parts", () => {
  assert.match(client, /fingerprintUploadFile/);
  assert.match(client, /checkpointStore\.setItem/);
  assert.match(client, /completedParts\.has\(partNumber\)/);
  assert.match(client, /checkpointStore\.removeItem/);
});

test("mounted Smart Capture uses the resumable multipart client", () => {
  assert.match(page, /uploadResumableMultipart/);
  assert.match(page, /beginMultipartTask/);
  assert.match(page, /resumeMultipartTask/);
  assert.match(page, /completeMultipartTask/);
});

test("router exposes begin, resume, part, complete and abort without anonymous access", () => {
  for (const route of [
    "beginMultipartTask",
    "resumeMultipartTask",
    "presignMultipartPart",
    "completeMultipartTask",
    "abortMultipartTask",
  ]) {
    assert.match(router, new RegExp(`${route}: admittedTenantProcedure`));
  }
});

test("migration, PostgreSQL suite and source verifier are explicit CI gates", () => {
  assert.match(workflow, /smart-capture-multipart\.postgres\.integration\.test\.ts/);
  assert.match(workflow, /verify-resumable-multipart\.test\.mjs/);
  assert.match(schema, /SMART_CAPTURE_MULTIPART_TABLE/);
  const schemaVersion = schema.match(/LATEST_SCHEMA_THROUGH=(\d{4})/);
  assert.ok(schemaVersion, "expected a latest-schema version marker");
  assert.ok(Number(schemaVersion[1]) >= 74, "expected canonical schema 0074 or newer");
  assert.match(deploy, /0074_smart_capture_multipart_uploads\.sql/);
  assert.doesNotMatch(deploy, /LATEST_SCHEMA_THROUGH=0072/);
});


