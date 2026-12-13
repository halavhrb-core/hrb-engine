import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const probe = JSON.parse(readFileSync(new URL('./SERVICE_PROBE_20261213.json', import.meta.url), 'utf8'));

test('probe names its source, time, and canonical commit', () => {
  assert.equal(probe.probe_id, 'HRB-SVC-PROBE-20261213');
  assert.equal(probe.timezone, 'Asia/Riyadh');
  assert.equal(probe.canonical_branch, 'hrb-phase3-orchestration');
  assert.equal(probe.canonical_sha, '160e7c93db601cb091e06ae06602373aa65aac26');
  assert.match(probe.observed_at, /^\d{4}-\d{2}-\d{2}T/);
});

test('only receipt-backed amounts are stored, and renewal is not assumed', () => {
  assert.equal(probe.confirmed_receipts.length, 2);
  for (const receipt of probe.confirmed_receipts) {
    assert.equal(typeof receipt.amount_sar_monthly, 'number');
    assert.equal(receipt.newer_receipt, false);
    assert.equal(receipt.access_on_probe_day, true);
  }
  const halalas = probe.confirmed_receipts.reduce(
    (sum, receipt) => sum + Math.round(receipt.amount_sar_monthly * 100),
    0,
  );
  assert.equal(halalas, 22998);
});

test('duplicate connectors and the public TLS result stay explicit', () => {
  const asana = probe.live_connectors.find(item => item.service === 'Asana');
  assert.equal(asana.duplicate_connectors, 4);
  assert.equal(asana.same_account, true);
  assert.equal(probe.public_https.tls, 'timeout');
  assert.equal(probe.public_https.proves_host_down_from_inside, false);
  assert.equal(probe.n8n_same_morning.published, false);
  assert.equal(probe.n8n_same_morning.connector_in_this_session, false);
});

test('the repair loop is not claimed for tools that did not answer', () => {
  assert.ok(probe.closed_loop_today.works.includes('Cursor inspects and records'));
  assert.ok(probe.closed_loop_today.not_closed.includes('Sentry'));
  assert.ok(probe.closed_loop_today.not_closed.includes('HRB705 hosting'));
  assert.equal(probe.projects.find(item => item.name === 'الحماية المنزلية المعزولة').code, 'not_found');
});
