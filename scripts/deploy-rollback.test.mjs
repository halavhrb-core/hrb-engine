import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const source = readFileSync(new URL("./deploy-canonical-safe.sh", import.meta.url), "utf8");
const rollback = source.match(/^rollback_app_only\(\) \{[\s\S]*?^\}/m)?.[0];
assert.ok(rollback, "real deployment rollback function must be present");

for (const switched of [0, 1]) {
  test("actual rollback restores prior application and preserves DB, switched=" + switched, () => {
    const root = mkdtempSync(join(tmpdir(), "hrb-rollback-test-"));
    const old = join(root, "old"), candidate = join(root, "candidate"), bin = join(root, "bin");
    for (const dir of [old, candidate, bin]) mkdirSync(dir);
    writeFileSync(join(bin, "systemctl"), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$ROLLBACK_SERVICE_LOG"\n', { mode: 0o700 });
    const current = join(root, "current");
    symlinkSync(switched ? candidate : old, current);
    const script = "set -Eeuo pipefail\n" + rollback + "\ntrap rollback_app_only ERR\n(exit 17)\n";
    const result = spawnSync("bash", ["-c", script], { encoding: "utf8", env: {
      ...process.env, PATH: bin + ":" + process.env.PATH, OLD_TARGET: old, CURRENT: current,
      SWITCHED: String(switched), ROLLBACK_SERVICE_LOG: join(root, "services.log"),
    } });
    assert.equal(result.status, 17, result.stdout + result.stderr);
    assert.equal(realpathSync(current), old);
    assert.match(result.stdout, /ROLLBACK_TRIGGERED=YES/);
    assert.match(result.stdout, /ROLLBACK_DATABASE=NOT_ATTEMPTED_FORWARD_MIGRATIONS_LEFT_IN_PLACE/);
    const services = readFileSync(join(root, "services.log"), "utf8");
    assert.match(services, switched ? /^restart hrb-platform$/m : /^start hrb-platform$/m);
    assert.match(services, /restart hrb-frontend/);
  });
}

test("SSH fallback preserves the existing engineer checkout", () => {
  const workflow = readFileSync(new URL("../.github/workflows/hrb-deploy-ssh-fallback.yml", import.meta.url), "utf8");
  assert.doesNotMatch(workflow, /git (?:reset --hard|checkout)/);
  assert.match(workflow, /git show "\$EXPECTED_SHA:scripts\/deploy-from-ssh\.sh"/);
  assert.match(workflow, /git rev-parse origin\/hrb-phase3-orchestration/);
});


const refreshCanonicalRef = source.match(/^refresh_canonical_ref\(\) \{[\s\S]*?^\}/m)?.[0];
assert.ok(refreshCanonicalRef, "canonical-ref refresh function must be present");

const assertCanonicalCurrent = source.match(/^assert_canonical_current\(\) \{[\s\S]*?^\}/m)?.[0];
assert.ok(assertCanonicalCurrent);

function runCanonicalRefRefresh(fetchExit = "0", candidate = null) {
  const root = mkdtempSync(join(tmpdir(), "hrb-ref-refresh-test-"));
  const repo = join(root, "repo"), bin = join(root, "bin"), log = join(root, "git.log");
  mkdirSync(repo);
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), `#!/bin/sh
printf '%s\\n' "$*" >> "$GIT_CALL_LOG"
if [ "$3" = fetch ]; then exit "$GIT_FETCH_EXIT"; fi
if [ "$3" = rev-parse ]; then printf '%s\\n' 0267dd263af43f75e1b3daf3aa3513a920a30ce1; exit 0; fi
exit 91
`, { mode: 0o700 });
  // Match deployment's command substitution. A standalone invocation would
  // miss a failed fetch masked by rev-parse when Bash clears errexit.
  const script = ["set -Eeuo pipefail", refreshCanonicalRef, assertCanonicalCurrent,
    candidate ? "assert_canonical_current" : 'REMOTE_SHA="$(refresh_canonical_ref)"',
    'printf "%s\\n" "$REMOTE_SHA"'].join("\n");
  const result = spawnSync("bash", ["-c", script], { encoding: "utf8", env: {
    ...process.env, PATH: bin + ":" + process.env.PATH, REPO: repo,
    REMOTE_SHA: candidate ?? "", BRANCH: "hrb-phase3-orchestration", GIT_CALL_LOG: log, GIT_FETCH_EXIT: fetchExit,
  } });
  return { result, calls: readFileSync(log, "utf8").trim().split("\n") };
}

test("refreshes origin before resolving the canonical release", () => {
  const { result, calls } = runCanonicalRefRefresh();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout.trim(), "0267dd263af43f75e1b3daf3aa3513a920a30ce1");
  assert.ok(calls[0].endsWith("fetch --quiet --no-tags origin refs/heads/hrb-phase3-orchestration:refs/remotes/origin/hrb-phase3-orchestration"));
  assert.match(calls[1], /rev-parse --verify refs\/remotes\/origin\/hrb-phase3-orchestration\^\{commit\}$/);
});

test("fails closed when the canonical ref cannot be refreshed", () => {
  const { result, calls } = runCanonicalRefRefresh("23");
  assert.equal(result.status, 23, result.stdout + result.stderr);
  assert.equal(calls.length, 1);
  assert.match(calls[0], / fetch /);
  assert.doesNotMatch(calls[0], /rev-parse/);
});

test("refuses a stale or unverifiable head after tests and before public acceptance", () => {
  const stale = runCanonicalRefRefresh("0", "a".repeat(40));
  assert.equal(stale.result.status, 65);
  assert.match(stale.result.stdout, /FAIL=CANONICAL_HEAD_CHANGED/);
  assert.equal(runCanonicalRefRefresh("23", "a".repeat(40)).result.status, 23);
  assert.equal(runCanonicalRefRefresh("0", "0267dd263af43f75e1b3daf3aa3513a920a30ce1").result.status, 0);
  const checkpoints = [...source.matchAll(/^assert_canonical_current$/gm)].map(match => match.index);
  assert.equal(checkpoints.length, 2);
  assert.ok(checkpoints[0] > source.indexOf("DISPOSABLE_DATABASE_TESTS=PASS"));
  assert.ok(checkpoints[0] < source.indexOf("systemctl stop hrb-platform"));
  assert.ok(checkpoints[1] > source.indexOf('mv -Tf "$CURRENT.new" "$CURRENT"'));
  assert.ok(checkpoints[1] < source.indexOf("node scripts/verify-public-release.mjs"));
});

test("Microsoft tenant verification binds the input via psql stdin and stops on query errors", () => {
  const lookup = source.match(/^microsoft_tenant_count\(\) \{[\s\S]*?^\}/m)?.[0];
  assert.ok(lookup);
  assert.match(source, /TENANT_EXISTS="\$\(microsoft_tenant_count\)"/);
  const script = ["set -Eeuo pipefail", lookup,
    'docker() { printf "%s\\n" "$@" >&2; cat >&2; return "$MOCK_RC"; }',
    'TENANT_EXISTS="$(microsoft_tenant_count)"'].join("\n");
  for (const status of [0, 3]) {
    const tenant = "synthetic tenant's id";
    const result = spawnSync("bash", ["-c", script], { encoding: "utf8", env: {
      DB_USER: "synthetic", DB_NAME: "hrb_test", DEFAULT_TENANT_ID: tenant, MOCK_RC: String(status),
    } });
    assert.equal(result.status, status);
    const args = result.stderr.trim().split("\n");
    assert.equal(args.pop(), "SELECT count(*) FROM tenants WHERE id = :'tenant_id';");
    assert.deepEqual(args.slice(0, 5), ["exec", "-i", "hrb-postgres", "psql", "-X"]);
    assert.ok(args.includes("ON_ERROR_STOP=1"));
    assert.ok(args.includes("tenant_id=" + tenant));
    assert.ok(!args.some(arg => /^-\w*c/.test(arg)));
  }
});

test("deferred Maps does not use credentials or make a provider probe", () => {
  assert.doesNotMatch(source, /read_env \w*MAPS_|maps\.googleapis\.com|\$MAP_(?:SERVER|BROWSER)_KEY/);
  assert.match(source, /export VITE_GOOGLE_MAPS_BROWSER_KEY='' GOOGLE_MAPS_SERVER_API_KEY='' HRB_GOOGLE_MAPS_SERVER_ENABLED=false/);
  assert.match(source, /GOOGLE_MAPS_SERVER_PROBE=DEFERRED/);
  assert.match(source, /MAP_BROWSER_BUILD_BINDING=DEFERRED/);
});

test("canonical deployment preserves both 0072 migrations and verifies through 0081", () => {
  const schemaSource = readFileSync(new URL("./assert-latest-canonical-schema.sh", import.meta.url), "utf8");
  const migrations = source.match(/^MIGRATIONS=\(\n([\s\S]*?)^\)/m)[1].trim().split(/\s+/);
  assert.equal(new Set(migrations).size, migrations.length);
  assert.deepEqual(migrations.slice(-11), [
    "drizzle/0072_operational_assets.sql",
    "drizzle/0072_device_zone_inventory.sql",
    "drizzle/0073_smart_capture_qr_invites.sql",
    "drizzle/0074_smart_capture_multipart_uploads.sql",
    "drizzle/0075_site_live_recordings.sql",
    "drizzle/0076_sensor_event_inbox.sql",
    "drizzle/0077_commerce_order_inbox.sql",
    "drizzle/0078_whatsapp_account_identity.sql",
    "drizzle/0079_site_recording_delete_lease.sql",
    "drizzle/0080_sensor_event_active_scope.sql",
    "drizzle/0081_hr_case_files.sql",
  ]);
  for (const [text, count] of [[source, 2], [schemaSource, 1]]) {
    assert.deepEqual(text.match(/LATEST_SCHEMA_THROUGH=\d+/g), Array(count).fill("LATEST_SCHEMA_THROUGH=0081"));
  }
  for (const gate of [
    "OPERATIONAL_ASSET_TABLES", "OPERATIONAL_ASSET_COLUMNS", "OPERATIONAL_ASSET_NUMBER_UNIQUE",
    "OPERATIONAL_ASSET_MOVEMENT_APPEND_ONLY", "DEVICE_INVENTORY_EVIDENCE_COLUMNS",
    "DEVICE_INVENTORY_TRUTH_CONSTRAINTS", "DEVICE_ZONE_SCOPE_TRIGGER",
    "COMMERCE_ORDER_INBOX_TABLE", "COMMERCE_ORDER_INBOX_SCOPE_TRIGGER", "COMMERCE_ORDER_INBOX_REVIEW_INDEX",
    "SENSOR_EVENT_ACTIVE_SITE_SCOPE", "SENSOR_EVENT_ACTIVE_TENANT_SCOPE",
    "HR_CASE_TABLE", "HR_CASE_COLUMNS", "HR_CASE_REQUEST_KEY", "HR_CASE_EMPLOYEE_SCOPE",
    "HR_CASE_TENANT_FK", "HR_CASE_EVIDENCE_CHECKS", "HR_CASE_DISTINCT_RECORDS", "HR_CASE_PAGE_INDEX",
  ]) {
    assert.equal(schemaSource.split("assert_eq " + gate + " ").length, 2, gate);
  }
  assert.match(schemaSource, /COMMERCE_ORDER_INBOX_CONSTRAINTS 9/);
});

test("HR migration is repeatable and separates employee and candidate identities", () => {
  const sql = readFileSync(new URL("../drizzle/0081_hr_case_files.sql", import.meta.url), "utf8");
  const statements = sql.split("\n").filter(line => /^CREATE /.test(line));
  assert.equal(statements.length, 5);
  for (const stmt of statements) assert.match(stmt, /^CREATE (?:UNIQUE )?(?:INDEX|TABLE) IF NOT EXISTS /);
  assert.match(sql, /CONSTRAINT hr_cases_request_uq UNIQUE \(tenant_id, request_id\)/);
  assert.match(sql, /FOREIGN KEY \(tenant_id, employee_id\)\s+REFERENCES employees\(tenant_id, id\)/);
  assert.match(sql, /hr_cases_by_employee ON hr_case_files\s+\(tenant_id,kind,employee_id,/);
  assert.match(sql, /hr_cases_by_candidate ON hr_case_files\s+\(tenant_id,lower\(candidate_ref\),/);
  assert.equal(sql.match(/phase <> 'cancelled'/g)?.length, 2);
  assert.doesNotMatch(sql, /^(?:DROP|TRUNCATE|DELETE|UPDATE|INSERT)\b/im);
});
