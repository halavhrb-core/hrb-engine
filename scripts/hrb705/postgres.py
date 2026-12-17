"""PostgreSQL cutover for the existing hrb-postgres deployment. No down migration."""
import hashlib
import os
import re
import secrets
import subprocess
from pathlib import Path
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parents[2]


def need(ok, msg):
    if not ok:
        raise ValueError(msg)


def plan(root=ROOT):
    # Consume the ordered production plan, never the CI bootstrap or Drizzle's partial journal.
    source = (root / 'scripts/deploy-canonical-safe.sh').read_text()
    groups = re.findall(r'^MIGRATIONS=\(\n([^)]*)\n\)$', source, re.M)
    need(len(groups) == 1, 'AMBIGUOUS_MIGRATION_PLAN')
    names = [x.strip() for x in groups[0].splitlines()]
    need(len(set(names)) == len(names) == 80 and names[-1] == 'drizzle/0081_hr_case_files.sql',
         'REVIEW_NEW_MIGRATION_PLAN')
    digest = hashlib.sha256()
    for n in names:
        need(re.fullmatch(r'drizzle/[0-9]{4}[a-z]?_[a-z0-9_]+\.sql', n), 'SQL_PATH')
        f = root / n
        need(f.resolve() == f and f.is_file(), 'MISSING_SQL')
        body = f.read_bytes()
        need(body.strip() and not re.search(rb'(?im)^\s*(?:drop\s+(?:database|schema|table)|truncate\s+(?:table\s+)?\w|delete\s+from|\\!)\b', body), 'DESTRUCTIVE_SQL')
        digest.update(n.encode() + b'\0' + hashlib.sha256(body).digest())
    need(all(int(f.name[:4]) <= 81 for f in (root / 'drizzle').glob('[0-9][0-9][0-9][0-9]*.sql')), 'UNREVIEWED_MIGRATIONS')
    return names, digest.hexdigest()


def file_sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


class Database:
    prefix = ('docker', 'exec', '-i', 'hrb-postgres')

    def __init__(self, url, state):
        target = urlsplit(url)
        self.user, self.db = unquote(target.username or ''), unquote(target.path[1:])
        need(target.scheme in ('postgres', 'postgresql') and target.hostname in
             ('127.0.0.1', 'localhost', 'hrb-postgres') and (target.port or 5432) == 5432
             and not target.query and not target.fragment, 'DB_NOT_LOCAL')
        for name in (self.user, self.db):
            need(re.fullmatch('[a-zA-Z_][a-zA-Z0-9_]{0,62}', name), 'UNSAFE_DATABASE_ID')
        need(self.db not in ('postgres', 'template0', 'template1', 'hrb_n8n', 'hrb_autonomy')
             and 'test' not in self.db and not self.db.startswith('hrb_preflight_'), 'WRONG_DATABASE')
        self.state = state
        self.names, self.digest = plan()

    def invoke(self, *args, stdin=None, stdout=subprocess.PIPE):
        p = subprocess.run([*self.prefix, *args], stdin=stdin or subprocess.DEVNULL, stdout=stdout,
                           stderr=subprocess.PIPE, timeout=1800)
        need(p.returncode == 0, 'PG_' + args[0].upper() + '_FAILED')
        return p.stdout

    def sql(self, db, query=None, stdin=None):
        args = ('-c', query) if query is not None else ()
        return self.invoke('psql', '-X', '-w', '-v', 'ON_ERROR_STOP=1', '-U', self.user,
                           '-d', db, '-Atq', *args, stdin=stdin).decode().strip()

    def health(self):
        # Prove the local port belongs to the very same container used for migration.
        published = subprocess.check_output(['docker', 'port', 'hrb-postgres', '5432/tcp'],
                                            timeout=10, text=True).splitlines()
        need('127.0.0.1:5432' in published, 'DB_PORT_NOT_PRIVATE')
        need(all(x in ('127.0.0.1:5432', '[::1]:5432') for x in published), 'DB_PORT_EXPOSED')
        need(self.sql(self.db, "select current_database()||':'||pg_is_in_recovery()::text") ==
             self.db + ':false', 'DB_NOT_WRITABLE')
        need(self.sql(self.db, "select (to_regclass('public.tenants') is not null)::int") == '1',
             'MISSING_CORE_SCHEMA')

    def snapshot(self, name, schema):
        target = self.state / name
        with target.open('xb') as out:
            self.invoke('pg_dump', '-w', '-U', self.user, '-d', self.db, '-Fc', '--lock-wait-timeout=10s',
                        *(['--schema-only'] if schema else []), stdout=out)
            out.flush()
            os.fsync(out.fileno())
        need(target.stat().st_size > 0, 'EMPTY_BACKUP')
        with target.open('rb') as stream:
            listing = self.invoke('pg_restore', '--list', stdin=stream)
        need(b' TABLE ' in listing, 'INVALID_BACKUP')
        return target, file_sha(target)

    def verify(self, db):
        subprocess.run(['bash', 'scripts/assert-latest-canonical-schema.sh', self.user, db],
                       cwd=ROOT, check=True, timeout=600, stdout=subprocess.PIPE)

    def satisfied(self, db, name):
        # Only two non-repeatable files. Verify the postcondition, never match stderr.
        if name == 'drizzle/0011a_reconcile_legacy_incidents.sql':
            return self.sql(db, """select count(*) from information_schema.columns
                where table_schema='public' and table_name='incidents' and is_nullable='NO'
                and column_name in ('tenant_id','incident_number','incident_type','severity','occurred_at')
                and exists(select 1 from pg_constraint where conrelid=to_regclass('public.incidents')
                and conname='incidents_tenant_number_unique' and convalidated and contype='u')""") == '5'
        if name == 'drizzle/0078_whatsapp_account_identity.sql':
            checks = self.sql(db, """select conname||':'||pg_get_constraintdef(oid)
                from pg_constraint where conrelid='public.whatsapp_webhook_events'::regclass
                and convalidated and conname in ('whatsapp_webhook_events_account_identity_fk',
                'whatsapp_webhook_events_payload_digest_ck') order by conname""")
            if checks:
                fk = 'whatsapp_webhook_events_account_identity_fk:FOREIGN KEY (tenant_id, waba_id, phone_number_id) REFERENCES whatsapp_business_accounts(tenant_id, waba_id, phone_number_id) ON DELETE RESTRICT'
                digest = "whatsapp_webhook_events_payload_digest_ck:CHECK ((payload_sha256 ~ '^[0-9a-f]{64}$'::text))"
                need(checks.replace('(payload_sha256)::text','payload_sha256').splitlines()==[fk,digest], '0078_DRIFT')
                return True
        return False

    def migrate(self, db):
        need(plan() == (self.names, self.digest), 'CHANGED_PLAN')
        applied, verified = 0, 0
        for name in self.names:
            if self.satisfied(db, name):
                verified += 1
                continue
            with (ROOT / name).open('rb') as f:
                try:
                    self.sql(db, stdin=f)
                    applied += 1
                except ValueError as exc:
                    raise ValueError('MIGRATION_' + Path(name).stem) from exc
        need(self.satisfied(db, 'drizzle/0078_whatsapp_account_identity.sql'), '0078_MISSING')
        self.verify(db)
        self.last = {'executed':applied, 'already_present_verified':verified}

    def rehearse(self):
        self.health()
        backup, digest = self.snapshot('schema.dump', True)
        shadow = 'hrb_preflight_' + secrets.token_hex(10)
        self.invoke('createdb', '-w', '-U', self.user, '-T', 'template0', shadow)
        try:
            with backup.open('rb') as payload:
                self.invoke('pg_restore', '-w', '--exit-on-error', '-U', self.user, '-d', shadow,
                            '--no-owner', '--no-privileges', stdin=payload)
            self.migrate(shadow)
        finally:
            self.invoke('dropdb', '-w', '-U', self.user, shadow)
        return digest

    def cutover(self):
        self.health()
        count = self.sql(self.db, "select count(*) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and backend_type='client backend'")
        need(count == '0', 'ACTIVE_DATABASE_CLIENTS')
        backup, digest = self.snapshot('pre-cutover.dump', False)
        (self.state / 'pre-cutover.sha256').write_text(digest + '\n')
        need(file_sha(backup) == digest, 'BACKUP_CHANGED')
        self.migrate(self.db)
        return digest
