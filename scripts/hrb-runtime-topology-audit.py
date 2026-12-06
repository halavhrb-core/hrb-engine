#!/usr/bin/env python3
"""Read-only topology evidence. Does not deploy, restart, read data, or change firewall."""
import argparse
import datetime as dt
import ipaddress
import json
import subprocess
import unittest

ROLES = ('app', 'postgres', 'redis', 'n8n', 'minio')
PRIVATE = {'postgres', 'redis', 'n8n', 'minio'}
SENSITIVE = {1521, 3306, 5432, 5678, 6379, 9000, 9001, 4222, 8222}
PERSIST = {'postgres', 'redis', 'n8n', 'minio'}
TEMPLATE = ('{"name":{{json .Name}},"running":{{json .State.Running}},'
            '"health":{{if .State.Health}}{{json .State.Health.Status}}{{else}}null{{end}},'
            '"restart":{{json .HostConfig.RestartPolicy.Name}},'
            '"network":{{json .HostConfig.NetworkMode}},'
            '"ports":{{json .NetworkSettings.Ports}},'
            '"mounts":{{json .Mounts}},"image_id":{{json .Image}}}')


def loopback(ip):
    try:
        return ipaddress.ip_address(ip).is_loopback
    except ValueError:
        return False


def collect(role_map):
    # Query only selected metadata, never container environment or logs.
    def run(args):
        return subprocess.run(args, check=True, capture_output=True,
                              text=True, timeout=20).stdout
    ids = run(['docker', 'ps', '-aq']).splitlines()
    rows = [json.loads(run(['docker', 'inspect', '--format', TEMPLATE, cid]))
            for cid in ids]
    for row in rows:
        row['name'] = row['name'].lstrip('/')
        # Do not emit host paths, mount names, or mount source locations.
        row['persistent'] = any(m.get('Type') in ('volume', 'bind') and
                                m.get('RW') is True for m in row.pop('mounts', []))
    listeners = None
    try:
        listeners = []
        for line in run(['ss', '-H', '-lnt']).splitlines():
            local = line.split()[3]
            host, port = local.rsplit(':', 1)
            if int(port) in SENSITIVE and not loopback(host.strip('[]')):
                listeners.append(int(port))
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        listeners = None
    return evaluate(rows, role_map, listeners)


def evaluate(rows, role_map, listeners):
    findings, roles = [], {}
    by_name = {r['name']: r for r in rows}
    for role in ROLES:
        row = by_name.get(role_map.get(role))
        if row is None:
            roles[role] = 'UNVERIFIED'
            findings.append('missing role: ' + role)
            continue
        problems = []
        if not row.get('running'):
            problems.append('not running')
        if row.get('health') != 'healthy':
            problems.append('health not verified')
        if row.get('restart') not in ('always', 'unless-stopped'):
            problems.append('restart policy not verified')
        if role in PERSIST and not row.get('persistent'):
            problems.append('no writable persistent mount detected')
        if row.get('network') == 'host':
            problems.append('host networking requires separate review')
        if role in PRIVATE:
            for key, bindings in (row.get('ports') or {}).items():
                for binding in bindings or []:
                    if not loopback(binding.get('HostIp', '')):
                        problems.append('non-loopback published port ' + key)
        roles[role] = {'name': row['name'], 'status': 'REVIEW' if problems else 'OBSERVED_OK',
                       'image_id': row.get('image_id'), 'findings': problems}
        findings.extend(role + ': ' + p for p in problems)
    # Look for additional containers publishing sensitive ports, even if unmapped.
    for row in rows:
        for key, bindings in (row.get('ports') or {}).items():
            for binding in bindings or []:
                host_port = binding.get('HostPort', '')
                if (key.split('/')[0] in {str(p) for p in SENSITIVE} or
                    host_port in {str(p) for p in SENSITIVE}) and not loopback(binding.get('HostIp', '')):
                    findings.append('sensitive non-loopback mapping: ' + row['name'] + ' ' + key)
    if listeners is None:
        findings.append('host listeners unverified')
    elif listeners:
        findings.append('sensitive non-loopback host listeners: ' + ','.join(map(str, sorted(set(listeners)))))
    return {'roles': roles, 'observed_container_names': sorted(by_name),
            'findings': sorted(set(findings)),
            'topology': 'REVIEW' if findings else 'OBSERVED_OK',
            'cutover': 'NOT_AUTHORIZED_BY_THIS_PROBE',
            'required_separate_evidence': ['authenticated host and deployed SHA',
                'external IPv4/IPv6 ingress test and Docker firewall review',
                'backup plus isolated restore for all stateful services',
                'queue durability and no duplicate external writes',
                'phone-only and provider-failure acceptance',
                'customer/vendor-approved ONYX read-only pilot and reconciliation']}


class ProbeTests(unittest.TestCase):
    def setUp(self):
        self.mapping = {r: r for r in ROLES}
        self.rows = [dict(name=r, running=True, health='healthy', restart='unless-stopped',
                          persistent=True, network='bridge', ports={}) for r in ROLES]

    def test_nominal_never_authorizes_cutover(self):
        result = evaluate(self.rows, self.mapping, [])
        self.assertEqual(result['topology'], 'OBSERVED_OK')
        self.assertEqual(result['cutover'], 'NOT_AUTHORIZED_BY_THIS_PROBE')

    def test_missing_role(self):
        self.assertEqual(evaluate(self.rows[:-1], self.mapping, [])['topology'], 'REVIEW')

    def test_stopped(self):
        self.rows[0]['running'] = False
        self.assertEqual(evaluate(self.rows, self.mapping, [])['topology'], 'REVIEW')

    def test_unknown_health(self):
        self.rows[1]['health'] = None
        self.assertEqual(evaluate(self.rows, self.mapping, [])['topology'], 'REVIEW')

    def test_restart_and_storage(self):
        self.rows[2].update(restart='no', persistent=False)
        self.assertEqual(len(evaluate(self.rows, self.mapping, [])['roles']['redis']['findings']), 2)

    def test_public_mapping_and_ipv6(self):
        self.rows[1]['ports'] = {'5432/tcp': [{'HostIp': '::', 'HostPort': '5432'}]}
        self.assertEqual(evaluate(self.rows, self.mapping, [])['topology'], 'REVIEW')

    def test_loopback(self):
        self.rows[1]['ports'] = {'5432/tcp': [{'HostIp': '127.0.0.1', 'HostPort': '5432'}]}
        self.assertEqual(evaluate(self.rows, self.mapping, [])['topology'], 'OBSERVED_OK')

    def test_host_network_and_unknown_listeners(self):
        self.rows[0]['network'] = 'host'
        self.assertEqual(evaluate(self.rows, self.mapping, None)['topology'], 'REVIEW')

    def test_unmapped_sensitive_port(self):
        self.rows.append(dict(name='other', ports={'9001/tcp': [{'HostIp': '0.0.0.0', 'HostPort': '19001'}]}))
        self.assertEqual(evaluate(self.rows, self.mapping, [])['topology'], 'REVIEW')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--role', action='append', default=[], metavar='ROLE=CONTAINER')
    parser.add_argument('--self-test', action='store_true')
    args = parser.parse_args()
    if args.self_test:
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(ProbeTests)
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    mapping = {}
    for entry in args.role:
        role, sep, name = entry.partition('=')
        if not sep or role not in ROLES or not name or role in mapping or name in mapping.values():
            parser.error('Use a unique ROLE=CONTAINER for each role: ' + ', '.join(ROLES))
        mapping[role] = name
    try:
        result = collect(mapping)
    except (OSError, subprocess.SubprocessError, ValueError, KeyError):
        result = {'topology': 'UNVERIFIED', 'cutover': 'NOT_AUTHORIZED_BY_THIS_PROBE',
                  'findings': ['Docker metadata unavailable; verify access on the target host.']}
    result['observed_at_utc'] = dt.datetime.now(dt.timezone.utc).isoformat()
    print(json.dumps(result, indent=2))
    return 0 if result['topology'] == 'OBSERVED_OK' else 2


if __name__ == '__main__':
    raise SystemExit(main())
