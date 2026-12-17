"""Local synthetic replay for HRB PR 76. No credentials, network calls or business actions."""
import argparse
import datetime as dt
import fcntl
import hashlib
import importlib.util
import json
import re
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

BASE = '3c509847e13f61740b6a7485bfbb59c12444c680'
PIN = {
    'scripts/hrb_workspace.py': 'ffc12cf9922af25a0bde8f3446774851da6f82cfeb2560dd984e54eceec35bb7',
    'scripts/hrb-coordinator.py': '562b537a2d997a0374903c40c65543739dda1c24ee81efc8858c9b54c6ab81de',
    'config/source-bound-agents.json': '1ed22505669c3175367a4c4ab649d7c2188c274e91bd2803caf7281e3c02ab04',
    'config/orchestration-workspace.json': 'f6b585055e3c8c377e247ab8e569fba6eec288d0bb5a94739119c3267c956e93',
    'config/source-governance.json': '54c185568ae2e151a2977eeaecb353bd15c042dd6f54f3526f27b78c3d195f70',
    'integrations/n8n/workflows/barq-operation-guard.json': '72f571d784b0f5a7fb9954b81ff7ea96dd12db4fe5eb1eeb29d076f0c8a59137',
    'integrations/n8n/scripts/operation-guard.sql': '5c99d487f1a7c7fe81f2bed77140ed4c98aa889625e9cc7546e9e38df8259b80',
}
if not __debug__:
    raise RuntimeError('Run without Python optimization')
args = argparse.ArgumentParser()
args.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
root = args.parse_args().root.resolve()
for relative, expected in PIN.items():
    if hashlib.sha256((root / relative).read_bytes()).hexdigest() != expected:
        raise ValueError('PR 76 input changed: ' + relative)
sys.path.insert(0, str(root / 'scripts'))
import hrb_workspace as workspace
spec = importlib.util.spec_from_file_location('coordinator', root / 'scripts/hrb-coordinator.py')
coordinator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(coordinator)


def command(argv, data=None, must_pass=True):
    return subprocess.run(argv, cwd=root, text=True, input=data, capture_output=True,
                          timeout=90, check=must_pass)


def rejected(code, func, *values):
    try:
        func(*values)
    except workspace.WorkspaceError as exc:
        assert str(exc) == code, str(exc)
        return
    raise AssertionError('Expected rejection: ' + code)


def stock_tests():
    result = {}
    for file in ['scripts/test-hrb-coordinator.py', 'scripts/test-hrb-workspace.py']:
        test = command([sys.executable, '-B', file])
        result[file] = int(re.search(r'Ran (\d+) tests', test.stderr).group(1))
    file = 'integrations/n8n/scripts/operation-guard.test.mjs'
    test = command(['node', '--test', '--test-reporter=tap', file])
    result[file] = int(re.search(r'# pass (\d+)', test.stdout).group(1))
    assert list(result.values()) == [13, 19, 3]
    return result


def controller(state):
    """Test process lock and persistence with separate actual CLI invocations."""
    argv = [sys.executable, '-B', 'scripts/hrb-coordinator.py', '--offline',
            '--root', str(root), '--state', str(state)]
    first = json.loads(command(argv).stdout)
    checkpoint = (state/'state.json').read_bytes()
    with (state/'run.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        contender = command(argv, must_pass=False)
        assert contender.returncode and 'BlockingIOError' in contender.stderr
        assert checkpoint == (state/'state.json').read_bytes()
    second = json.loads(command(argv).stdout)
    current = json.loads((state/'state.json').read_text())
    assert first['dispatched_this_run'] == first['specialist_count'] == 6
    assert second['dispatched_this_run'] == 0
    assert current['model_status'] == 'OFFLINE_SKIPPED'
    assert current['business_execution'] is False and current['n8n_dependency'] is False
    return dict(first=first, restart=second, contender_blocked=True,
                actual_scope=current['automatic_tool_scope'],
                specialist_ids=sorted(current['schedules']),
                business_execution=current['business_execution'])


def load_case(temp, agents, governance):
    # One slot per synthetic audit and registry ID. This deliberately does not
    # activate any of the specialists outside the configured workspace.
    items = [dict(tenant_id='synthetic-A', action='audit_registered_sources',
                  operation_id=f"{agent['id']}:{slot:02}", agent=agent['id'], slot=slot)
             for agent in agents for slot in range(1, 30)]
    assert len(items) == 841
    guard = json.loads(command(['node', str(Path(__file__).with_name('check-hrb-guard29.mjs').resolve())],
                               json.dumps(items)).stdout)
    def key(item):
        return hashlib.sha256(json.dumps([item['tenant_id'], item['action'], item['operation_id']],
                                         separators=(',', ':')).encode()).hexdigest()
    index = {key(item): item for item in items}
    assert len(index) == 841
    assert key(dict(items[0], tenant_id='synthetic-B')) not in index
    queue = [dict(idempotency_key=k, priority=i, status='PENDING') for i, k in enumerate(index)]
    rejected('DUPLICATE_IDEMPOTENCY_KEY', workspace.claim_work, queue + queue, 'worker', 0)

    # A worker checkpoints its lease but never finishes. Simulated time uses seconds.
    queue, lost = workspace.claim_work(queue, 'worker-1', 0, 30)
    lease = lost['idempotency_key']
    queue = workspace.heartbeat_work(queue, lease, 'worker-1', 5, 30)
    coordinator.atomic(temp/'queue.json', queue)
    del queue
    queue = json.loads((temp/'queue.json').read_text())
    _, other = workspace.claim_work(queue, 'worker-2', 34, 30)
    assert other['idempotency_key'] != lease
    restored, recovered = workspace.claim_work(queue, 'worker-2', 35, 30)
    assert recovered['idempotency_key'] == lease
    rejected('LEASE_OWNER_OR_EXPIRY_MISMATCH', workspace.heartbeat_work, restored,
             lease, 'worker-1', 36, 30)
    by_id = {a['id']: a for a in agents}
    done = set()
    history = []
    states = Counter()
    for n in range(841):
        if n == 0:
            queue, claim = restored, recovered
        else:
            queue, claim = workspace.claim_work(queue, 'worker-2', 35 + n, 30)
        k = claim['idempotency_key']
        assert k not in done and claim['lease_owner'] == 'worker-2'
        item = index[k]
        routed = workspace.route_work(item)
        assert not routed['business_execution'] and not routed['permission_expansion']
        audit = coordinator.audit(by_id[item['agent']], governance, root)
        assert audit['business_execution'] is False
        states[audit['status']] += 1
        history = workspace.append_evidence(history, {
            'idempotency_key': k, 'status': audit['status'], 'scope': 'synthetic_inventory_only'
        })
        # The harness records completion of the audit call. PR76 exposes no
        # durable queue completion API through hrb_workspace.py.
        assert queue[n]['idempotency_key'] == k
        queue[n]['status'] = 'COMPLETED'
        done.add(k)
    assert done == set(index)
    assert workspace.claim_work(queue, 'worker-3', 2000)[1] is None
    assert len(history) == len(done) == 841
    assert len(workspace.append_evidence(history, {'kind':'seal'})) == 842
    altered = history.copy()
    altered[419] = dict(altered[419], status='unexpected')
    rejected('EVIDENCE_CHAIN_BROKEN', workspace.append_evidence, altered, {})
    return dict(synthetic_source_audits=len(history), distinct_ids=len(done), audit_results=dict(states),
                already_completed_reopened=0, duplicate_queue_rejected=True, abandoned_lease_recovered=True,
                premature_reclaim_denied=True, stale_owner_heartbeat_denied=True,
                chain_digest=history[-1]['digest'], modified_receipt_rejected=True,
                completion_written_by='TEST_HARNESS_ONLY', guard=guard)


with tempfile.TemporaryDirectory(prefix='hrb-matrix-') as folder:
    temp = Path(folder)
    agents = json.loads((root/'config/source-bound-agents.json').read_text())['agents']
    governance = json.loads((root/'config/source-governance.json').read_text())
    assert len(set(a['id'] for a in agents if a['enabled'])) == len(agents) == 29
    registrations = {a['id']:coordinator.audit(a, governance, root)['status'] for a in agents}
    results = dict(repository='halavhrb-core/hrb-engine', pr=76, source_ref=BASE, pinned_sha256=PIN,
                   scope='LOCAL_OFFLINE_SYNTHETIC_AUDITS', stock_tests=stock_tests(),
                   controller=controller(temp/'state'), source_status_by_id=registrations,
                   matrix=load_case(temp, agents, governance), remote_actions=0,
                   unresolved=['PostgreSQL admission and concurrent replay', 'HRB705 systemd timer',
                               'self-hosted n8n caller and replay receipt', 'business effects and recovery'],
                   at=dt.datetime.now(dt.timezone(dt.timedelta(hours=3))).isoformat())
    print(json.dumps(results, ensure_ascii=False, indent=2))
