import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

const timers = [
  ["ops/systemd/hrb-coordinator.timer", "hrb-coordinator.service"],
  ["ops/systemd/hrb-platform-maintenance.timer", "hrb-platform-maintenance.service"],
];

test("local schedulers catch one missed calendar activation", () => {
  for (const [path, unit] of timers) {
    const timer = read(path);
    assert.match(timer, /^OnCalendar=\*-\*-\* 09:00:00 Asia\/Riyadh$/m, path);
    assert.match(timer, /^Persistent=true$/m, path);
    assert.equal(timer.match(/^OnCalendar=/gm)?.length, 1, path);
    assert.doesNotMatch(timer, /^On(?:Boot|UnitActive|UnitInactive)Sec=/m, path);
    assert.match(timer, new RegExp("^Unit=" + unit.replaceAll(".", "\\.") + "$", "m"), path);
  }
});

test("oneshot workers prevent overlap and preserve durable state", () => {
  for (const service of [
    "ops/systemd/hrb-coordinator.service",
    "ops/systemd/hrb-platform-maintenance.service",
  ]) {
    assert.match(read(service), /^Type=oneshot$/m, service);
  }

  const coordinator = read("scripts/hrb-coordinator.py");
  const maintenance = read("scripts/platform-maintenance.py");
  assert.match(coordinator, /fcntl\.LOCK_EX\s*\|\s*fcntl\.LOCK_NB/);
  assert.match(maintenance, /fcntl\.LOCK_EX\s*\|\s*fcntl\.LOCK_NB/);
  assert.match(coordinator, /def atomic\(/);
  assert.match(maintenance, /def atomic_write\(/);
});
