"""Check one local daily execution and return only a receipt, never tenant data."""
import datetime as dt
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(HERE.parent)]
import n8n
from n8n import require

spec = importlib.util.spec_from_file_location('hrb_coordinator', ROOT/'scripts/hrb-coordinator.py')
coordinator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(coordinator)


def today():
    return dt.datetime.now(ZoneInfo('Asia/Riyadh')).date().isoformat()


def agents():
    data = json.loads((ROOT/'config/source-bound-agents.json').read_bytes())
    ids = [r['id'] for r in data['agents'] if r['enabled'] and r['private_owner_only']]
    require(len(ids) == len(set(ids)) == 29 and 'coordinator' in ids and
            all(re.fullmatch(r'[a-zA-Z0-9_.:-]{1,100}', a) for a in ids), 'AGENT_REGISTRY')
    return ids


def guard_count(pg, tenant, day, receipts):
    # Tenant, date and all identifiers are bound via psql variables or generated digests.
    values = []
    for rec in receipts:
        agent, rid = rec['agent_id'], rec['request_id']
        require(re.fullmatch(r'[a-zA-Z0-9_.:-]{1,100}', agent), 'UNEXPECTED_AGENT')
        for i in range(29):
            key = coordinator.sha_json([tenant, rid, agent, i])
            values.append("('hrb.local.%s','%s')" % (agent, key))
    sql = """SET statement_timeout='10s';
        WITH expected(action,operation_id) AS (VALUES %s)
        SELECT count(DISTINCT a.operation_id) FROM expected e
        JOIN hrb_n8n_guard.admissions a USING(action,operation_id)
        JOIN hrb_local.worker_binding b ON b.worker='hrb_autonomy' AND b.tenant=a.tenant_id
        JOIN hrb_n8n_guard.daily d ON d.tenant_id=a.tenant_id AND d.local_day=:'day'::date AND d.total>=841
        WHERE a.tenant_id=:'tenant'
          AND (a.accepted_at AT TIME ZONE 'Asia/Riyadh')::date=:'day'::date;
    """ % ','.join(values)
    return int(n8n.query(pg, sql, '-v', 'day='+day, '-v', 'tenant='+tenant))


def certify(proof, pg, tenant, build, day, lab=False):
    require(day == today() and re.fullmatch('[0-9a-f]{64}', build), 'STALE_DAY_OR_BUILD')
    require(pg['PGDATABASE'] == ('hrb_autonomy_test' if lab else 'hrb_autonomy')
            and (tenant == 'lab-a') is lab, 'DATABASE_SCOPE')
    require(type(proof['cycles']) is int and 1 <= proof['cycles'] <= 100
            and type(proof['dispatched']) is bool and proof['foreign_rejected'] == 841, 'DAILY_POLICY')
    checked = coordinator.check_daily(proof['report'], build, day, tenant, lab, agents())
    accepted = guard_count(pg, tenant, day, checked['receipts'])
    require(accepted == checked['operations'] == 841, 'MISSING_GUARD_ADMISSIONS')
    return dict(checked, foreign_rejected=proof['foreign_rejected'], guard_accepted=accepted,
                cycles=proof['cycles'], dispatched=proof['dispatched'])


def verify():
    sha = os.environ['HRB_SHA']
    digest = os.environ['HRB_BUILD_SHA256']
    require(os.geteuid() == 0 and re.fullmatch('[0-9a-f]{40}', sha) and
            re.fullmatch('[0-9a-f]{64}', digest) and str(ROOT) == os.environ['HRB_ROOT']
            and ROOT == Path('/opt/hrb/releases')/sha, 'RELEASE_ROOT')
    state = Path(os.environ['HRB_STATE_DIR'])
    require(state.is_absolute() and state.resolve() == state and state.is_dir() and
            state.stat().st_uid == 0 and state.stat().st_mode & 0o077 == 0, 'PRIVATE_JOURNAL')
    origin = json.loads((state/'origin-live.json').read_bytes())
    activation = json.loads((state/'n8n-activate.json').read_bytes())
    observed = dt.datetime.fromisoformat(origin['observed_at'])
    require(origin['status'] == 'PASS' and origin['sha'] == sha and
            0 <= (dt.datetime.now(dt.timezone.utc) - observed).total_seconds() < 300, 'ORIGIN_GATE')
    day = today()
    require(day in activation['verified_days'] and activation['published'] == 2
            and activation['schedules'] == 1 and activation['max_days'] == 100, 'ACTIVATION')
    tenant, owner, n = n8n.config()
    for role in (owner, n):
        n8n.verify_role(role)
    require(not n8n.enabled('hrb-coordinator.timer') and not n8n.active('hrb-coordinator.timer')
            and not n8n.active('hrb-coordinator.service'), 'DUPLICATE_SCHEDULE')
    require(all(n8n.active(unit) for unit in n8n.UNITS) and n8n.inspect_db(n)[0] == sorted(n8n.IDS),
            'RUNTIME_DRIFT')
    proof = json.loads(n8n.cli('live'))
    return dict(certify(proof, owner, tenant, activation['build'], day), sha=sha, build_sha256=digest,
                workflow_sha256=n8n.DIGEST)


def main(args):
    n8n.workflows(n8n.FLOW.read_bytes())
    if args == ['--dry-run']:
        require(callable(coordinator.check_daily) and (HERE/'live.mjs').is_file(), 'LIVE_COMPONENT')
        return dict(status='DRY_RUN', agents=len(agents()), schedules=1, verified_operations=0,
                    mutations=0, business_execution=False, live_business_execution=False)
    require(args == ['--verify'], 'ARGUMENT')
    return verify()


if __name__ == '__main__':
    try:
        print(json.dumps(main(sys.argv[1:])))
    except Exception as error:
        print('LIVE_BLOCKED', error if isinstance(error, n8n.Gate) else type(error).__name__, file=sys.stderr)
        sys.exit(65)
