import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const client = readFileSync(
  "client/src/components/SiteLiveSession.tsx",
  "utf8"
);
const router = readFileSync(
  "server/routers/siteRecordingArchive.ts",
  "utf8"
);
const cameras = readFileSync(
  "client/src/pages/monitoring/Cameras.tsx",
  "utf8"
);
const uploadHelper = readFileSync(
  "client/src/lib/siteRecordingArchiveUpload.ts",
  "utf8"
);
const workflow = readFileSync(
  ".github/workflows/hrb-canonical-ci.yml",
  "utf8"
);

test("server archive is explicit opt-in and local download remains available", () => {
  assert.match(client, /\[archiveEnabled, setArchiveEnabled\] = useState\(false\)/);
  assert.match(client, /a\.download = siteRecordingFilename/);
  assert.match(client, /if \(archiveEnabled\)/);
  assert.match(client, /لم تطلب حفظ نسخة على خادم HRB/);
});

test("client prepares, uploads and finalizes in verified order", () => {
  const prepare = uploadHelper.indexOf("const prepared = await input.prepare");
  const upload = uploadHelper.indexOf("const uploaded = await");
  const finalize = uploadHelper.indexOf("const finalized = await input.finalize");
  assert.ok(prepare >= 0);
  assert.ok(upload > prepare);
  assert.ok(finalize > upload);
  assert.match(uploadHelper, /if \(!uploaded\.ok\) throw/);
  assert.match(client, /uploadSiteRecordingArchive\(/);
});

test("client sends exact blob size, media type and bounded measured duration", () => {
  assert.match(uploadHelper, /contentType: input\.contentType/);
  assert.match(uploadHelper, /contentLength: input\.blob\.size/);
  assert.match(client, /Math\.min\(\s*SITE_LOCAL_RECORDING_MAX_SECONDS/);
  assert.match(client, /durationSeconds,/);
});

test("retention choices stay within the server 1-30 day contract", () => {
  assert.match(client, /useState<1 \| 7 \| 30>\(7\)/);
  assert.deepEqual(
    [...client.matchAll(/<option value=\{(\d+)\}>/g)].map(match =>
      Number(match[1])
    ),
    [1, 7, 30]
  );
  assert.match(router, /retentionDays: z\.number\(\)\.int\(\)\.min\(1\)\.max\(MAX_RETENTION_DAYS\)/);
});

test("UI never claims server success before finalize completes", () => {
  const finalize = uploadHelper.indexOf("await input.finalize");
  const helperReturn = uploadHelper.indexOf("return {", finalize);
  const helperAwait = client.indexOf("await uploadSiteRecordingArchive");
  const success = client.indexOf("تحقق خادم HRB من نسخة الأرشيف");
  assert.ok(finalize >= 0);
  assert.ok(helperReturn > finalize);
  assert.ok(helperAwait >= 0);
  assert.ok(success > helperAwait);
  assert.match(client, /لم يعتمد خادم HRB نسخة الأرشيف/);
});

test("server independently enforces owner, active recording link and stored object proof", () => {
  assert.equal((router.match(/requireAdmin\\(ctx\\.user\\)/g) ?? []).length, 4);
  assert.match(router, /created_by=\$\{ctx\.user\.id\}/);
  assert.match(router, /status='ACTIVE'/);
  assert.match(router, /allow_recording=true/);
  assert.match(router, /await verifyStoredObject\(/);
  assert.match(router, /sizeToleranceBytes: 0/);
});

test("archive mutations revalidate current tenant-admin authority inside the transaction", () => {
  assert.match(router, /isTenantAdminRole\(user\.tenantRole\)/);
  assert.equal(
    (
      router.match(
        /await assertCurrentTenantAdmin\(tx, ctx\.tenantId, ctx\.user\.id\)/g
      ) ?? []
    ).length,
    4
  );
  assert.match(router, /JOIN tenant_memberships AS membership/);
  assert.match(router, /membership\.status='active'/);
  assert.match(router, /'admin','tenant_admin','owner','business_owner'/);
  assert.match(router, /actor\.role='admin'/);
  assert.match(router, /actor\.status='active'/);
  assert.match(router, /FOR SHARE OF actor, membership/);
});

test("mounted monitoring UI lists, plays and explicitly deletes verified archives", () => {
  assert.match(cameras, /siteRecordingArchive\.list\.useQuery/);
  assert.match(cameras, /siteRecordingArchive\.playback\.useMutation/);
  assert.match(cameras, /siteRecordingArchive\.remove\.useMutation/);
  assert.match(cameras, /src=\{playbackUrl\}/);
  assert.match(cameras, /window\.confirm/);
  assert.match(cameras, /رابطًا قصير العمر/);
  assert.doesNotMatch(cameras, /storageKey|storage_key/);
});

test("archive browser is mounted only for tenant administrators", () => {
  assert.match(cameras, /const canEdit = access\.data\?\.access\.role === "admin"/);
  assert.match(
    cameras,
    /siteRecordingArchive\.list\.useQuery\(\s*\{\},\s*\{ enabled: Boolean\(canEdit\) \}/
  );
  assert.match(cameras, /\{canEdit && \(\s*<section\s+aria-label="أرشيف تسجيلات المواقع"/);
});

test("canonical CI runs the mounted client archive contract", () => {
  assert.match(
    workflow,
    /node --test scripts\/verify-site-recording-client-archive\.test\.mjs/
  );
});
