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
    assert.match(services, /start hrb-platform/);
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

function runCanonicalRefRefresh(fetchExit = "0") {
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
  const script = "set -Eeuo pipefail\\n" + refreshCanonicalRef + "\\nrefresh_canonical_ref\\n";
  const result = spawnSync("bash", ["-c", script], { encoding: "utf8", env: {
    ...process.env, PATH: bin + ":" + process.env.PATH, REPO: repo,
    BRANCH: "hrb-phase3-orchestration", GIT_CALL_LOG: log, GIT_FETCH_EXIT: fetchExit,
  } });
  return { result, calls: readFileSync(log, "utf8").trim().split("\\n") };
}

test("refreshes origin before resolving the canonical release", () => {
  const { result, calls } = runCanonicalRefRefresh();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout.trim(), "0267dd263af43f75e1b3daf3aa3513a920a30ce1");
  assert.match(calls[0], /fetch --quiet --no-tags origin hrb-phase3-orchestration$/);
  assert.match(calls[1], /rev-parse --verify refs\/remotes\/origin\/hrb-phase3-orchestration\^\{commit\}$/);
});

test("fails closed when the canonical ref cannot be refreshed", () => {
  const { result, calls } = runCanonicalRefRefresh("23");
  assert.equal(result.status, 23, result.stdout + result.stderr);
  assert.equal(calls.length, 1);
  assert.match(calls[0], / fetch /);
  assert.doesNotMatch(calls[0], /rev-parse/);
});


test("canonical deployment applies and verifies migration 0077", () => {
  const schemaSource = readFileSync(new URL("./assert-latest-canonical-schema.sh", import.meta.url), "utf8");
  const previous = source.indexOf("drizzle/0076_sensor_event_inbox.sql");
  const latest = source.indexOf("drizzle/0077_commerce_order_inbox.sql");
  assert.ok(previous >= 0 && latest > previous, "0077 must follow 0076 in the production migration manifest");
  assert.equal((source.match(/LATEST_SCHEMA_THROUGH=0077/g) ?? []).length, 2);
  assert.doesNotMatch(source, /LATEST_SCHEMA_THROUGH=0075/);
  assert.match(schemaSource, /COMMERCE_ORDER_INBOX_TABLE/);
  assert.match(schemaSource, /COMMERCE_ORDER_INBOX_CONSTRAINTS 9/);
  assert.match(schemaSource, /COMMERCE_ORDER_INBOX_SCOPE_TRIGGER/);
  assert.match(schemaSource, /COMMERCE_ORDER_INBOX_REVIEW_INDEX/);
  assert.match(schemaSource, /LATEST_SCHEMA_THROUGH=0077/);
});
