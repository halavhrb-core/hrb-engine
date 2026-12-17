// Only the original Code nodes run here. The SQL receipts are explicit fixtures.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const workflow = JSON.parse(readFileSync('integrations/n8n/workflows/barq-operation-guard.json', 'utf8'));
const next = n => workflow.nodes.find(x => x.name === workflow.connections[n.name].main[0][0].node);
const trigger = workflow.nodes.find(n => n.type.endsWith('.executeWorkflowTrigger'));
const prepare = next(trigger);
const postgres = next(prepare);
const finish = next(postgres);
assert.match(postgres.parameters.query, /hrb_n8n_guard\.admit\(\$1::jsonb\)/);
const items = JSON.parse(readFileSync(0, 'utf8')).map(json => ({json}));
assert.equal(items.length, 841);
const original = [...items, ...items, {json: {action: 'audit'}}];
const run = (node, input) => JSON.parse(JSON.stringify(
  runInNewContext('(function(){' + node.parameters.jsCode + '\n})()', {
    $input: { all: () => input }, $: name => {
      assert.equal(name, trigger.name);
      return { all: () => original };
    }
  }, {timeout: 4000})[0].json));
const prepared = run(prepare, original).batch;
const distinct = items.map(({json}) => ({
  tenant_id: json.tenant_id, action: json.action, operation_id: json.operation_id
}));
assert.deepEqual(prepared, [...distinct, ...distinct, {}]);
assert.equal(new Set(distinct.map(i => JSON.stringify(i))).size, items.length);
const rows = prepared.map((_, idx) => ({json: idx < items.length
  ? {idx, status:'accepted', daily_count:idx+1, over_limit:idx+1>250}
  : {idx, status:idx<items.length*2 ? 'duplicate' : 'needs_identity', daily_count:null, over_limit:false}
}));
const report = run(finish, rows);
assert.deepEqual(report.accepted.map(a=>a.item), items.map(e => e.json));
assert.deepEqual(report.duplicates, items.map((_,i) => i + 841));
assert.deepEqual(report.needs_identity,[1682]);
assert.equal(report.accepted[249].over_limit,false);
assert.equal(report.accepted[250].over_limit,true);
assert.equal(report.accepted.filter(r=>r.over_limit).length,591);
assert.throws(()=>run(finish,rows.slice(1)), /Missing admission receipts/);
const invalid = structuredClone(rows);
invalid[250].json.over_limit = false;
assert.throws(()=>run(finish,invalid),/Invalid admission receipt/);
console.log(JSON.stringify({
  type:'CODE_NODE_MAPPING_WITH_SYNTHETIC_SQL_RECEIPTS',
  accepted:report.accepted.length, duplicates:report.duplicates.length,
  missing_identity:report.needs_identity.length, first_alert:report.accepted.find(r=>r.over_limit).daily_count,
  alert_count:report.accepted.filter(r=>r.over_limit).length,
  missing_row_rejected:true, wrong_limit_flag_rejected:true, postgres_executed:false
}));
