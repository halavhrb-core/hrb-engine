import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const file = new URL('../workflows/barq-operation-guard.json', import.meta.url);
const workflow = JSON.parse(readFileSync(file, 'utf8'));
const byName = name => workflow.nodes.find(node => node.name === name);
const next = node => byName(workflow.connections[node.name].main[0][0].node);
const trigger = workflow.nodes.find(n => n.type.endsWith('.executeWorkflowTrigger'));
const prepare = next(trigger);
const postgres = next(prepare);
const finish = next(postgres);
const run = (node, input, original = []) => {
  const result = runInNewContext('(function () {' + node.parameters.jsCode + '\n})()', {
    $input: { all: () => input }, $: name => {
      assert.equal(name, trigger.name);
      return { all: () => original };
    }
  }, { timeout: 1000 });
  return JSON.parse(JSON.stringify(result[0].json));
};

test('internal subworkflow, separate manual test and a single parameterized SQL batch', () => {
  assert.equal(workflow.active, false);
  assert.equal(workflow.settings.callerPolicy, 'workflowsFromSameOwner');
  assert.ok(workflow.nodes.every(n => !n.credentials && !n.type.match(/webhook|schedule/i)));
  assert.equal(postgres.type, 'n8n-nodes-base.postgres');
  assert.match(postgres.parameters.query, /hrb_n8n_guard\.admit\(\$1::jsonb\)/);
  assert.equal(postgres.parameters.options.queryReplacement, '={{ [JSON.stringify($json.batch)] }}');
  const manual = workflow.nodes.find(n => n.type.endsWith('.manualTrigger'));
  assert.equal(workflow.connections[next(manual).name], undefined);
  assert.equal(run(next(manual), [{json:{}}]).test, 'mapping_only');
});

test('only identity goes to PostgreSQL, each accepted item returns with its own receipt', () => {
  const scope = {tenant_id: 'A', action: 'create'};
  const original = [
    {...scope, request_id: 'a,b', label: 'الأول'},
    {...scope, idempotency_key: 'a,b'},
    {...scope, operation_id: null},
    {...scope, event_id: 0, label: 'الثاني'}
  ].map(json => ({json}));
  assert.deepEqual(run(prepare, original).batch, [
    {...scope, operation_id:'a,b'}, {...scope, operation_id:'a,b'}, {}, {...scope, operation_id:'0'}
  ]);
  const rows = [
    {idx:0, status:'accepted', daily_count:250, over_limit:false},
    {idx:1, status:'duplicate', daily_count:null, over_limit:false},
    {idx:2, status:'needs_identity', daily_count:null, over_limit:false},
    {idx:3, status:'accepted', daily_count:251, over_limit:true}
  ].map(json => ({json}));
  const result = run(finish, rows, original);
  assert.deepEqual(result.accepted.map(r => r.item), [original[0].json, original[3].json]);
  assert.deepEqual(result.accepted.map(r => r.over_limit), [false, true]);
  assert.deepEqual(result.duplicates, [1]);
  assert.deepEqual(result.needs_identity, [2]);
  assert.throws(() => run(finish, rows.slice(1), original), /Missing admission/);
  assert.throws(() => run(finish, rows.toReversed(), original), /Unexpected receipt/);
});

test('missing identity does not use an unstable execution ID or suppress a valid neighbor', () => {
  const make = value => ({json:{action:'create', tenant_id:'A', operation_id:value}});
  const inputs = [make('   '), make({}), make(1e20), make('x\0'), make('x')];
  assert.deepEqual(run(prepare, inputs).batch, [{},{},{},{},inputs[4].json]);
  assert.deepEqual(run(finish, [{json:{idx:0,status:'duplicate'}}], [inputs[4]]).accepted, []);
});
