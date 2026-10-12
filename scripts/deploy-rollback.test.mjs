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
