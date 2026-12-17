"""Real PostgreSQL 16 rehearsal on a private cluster without publishing a port."""
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile

from postgres import Database, ROOT, need, file_sha


class TestDB(Database):
    prefix = ()

    def health(self):
        need(self.sql(self.db, 'show data_directory') == str(self.state/'pg'), 'WRONG_CLUSTER')
        need(self.sql(self.db, 'show server_version_num').startswith('16'), 'NOT_PG16')

    def verify(self, db):
        subprocess.run(['bash', 'scripts/assert-latest-canonical-schema.sh', self.user, db,
                        '--disposable-loopback'], check=True, cwd=ROOT, stdout=subprocess.PIPE,timeout=150)


def run(*args, **opts):
    return subprocess.run(args, cwd=ROOT, check=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, **opts)


def main():
    need(os.getuid() != 0, 'NO_ROOT')
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            port = str(s.getsockname()[1])
        for key in list(os.environ):
            if key.startswith('PG') or key in ('DATABASE_URL','LD_PRELOAD'):
                del os.environ[key]
        os.environ.update(PGHOST='127.0.0.1', PGPORT=port, PGUSER='hrb', PGDATABASE='postgres',
                          PGPASSWORD=secrets.token_hex(24))
        (tmp/'pw').write_text(os.environ['PGPASSWORD']+'\n')
        run('initdb','--locale=C.UTF-8','-A','scram-sha-256','--pwfile='+str(tmp/'pw'),
            '-U','hrb','-D',tmp/'pg')
        run('pg_ctl','-D',tmp/'pg','-l',tmp/'log','-o',f"-p {port} -c listen_addresses='127.0.0.1' -c unix_socket_directories=''","-w","start")
        try:
            name = 'hrb_test_replay_760_'+port
            db = TestDB('postgresql://hrb@127.0.0.1/hrb_fixture',tmp)
            db.db = name
            run('createdb',name)
            db.health()
            os.environ.update(HRB_TEST_DB_NAME=name, HRB_TEST_DB_USER='hrb',HRB_TEST_DB_PORT=port,
                              HRB_TEST_DB_HOST='127.0.0.1',HRB_TEST_DB_PASSWORD=os.environ['PGPASSWORD'])
            run('bash','scripts/provision-test-database.sh',stderr=subprocess.PIPE)
            db.sql(name,"create table r4_integrity(k int primary key); insert into r4_integrity values(705)")
            db.sql(name, 'alter table whatsapp_webhook_events drop constraint whatsapp_webhook_events_account_identity_fk, drop constraint whatsapp_webhook_events_payload_digest_ck')
            # Use disposable names required by the existing 114-gate assertion script.
            from unittest.mock import patch
            with patch('postgres.secrets.token_hex',return_value=port):
                # Map only temporary names for the local verification command.
                class RehearsalDB(TestDB):
                    def invoke(self, *args, **opts):
                        args=[name+'_restore' if a=='hrb_preflight_'+port else a for a in args]
                        return super().invoke(*args, **opts)
                    def verify(self, target):
                        super().verify(name+'_restore' if target=='hrb_preflight_'+port else target)
                rehearsal = RehearsalDB('postgresql://hrb@127.0.0.1/hrb_fixture',tmp)
                rehearsal.db=name
                rehearsal.rehearse()
            digest=db.cutover()
            replay=db.last
            db.migrate(name)
            rerun=db.last
            need(file_sha(tmp/'pre-cutover.dump')==digest,'BACKUP_MISMATCH')
            run('createdb',name+'_restore')
            run('pg_restore','-e','-d',name+'_restore',tmp/'pre-cutover.dump')
            need(db.sql(name+'_restore','select k from r4_integrity')==db.sql(name,'select k from r4_integrity')=='705','DATA_MISMATCH')
            need(not db.satisfied(name+'_restore','drizzle/0078_whatsapp_account_identity.sql'),'NOT_PRECUTOVER')
            db.migrate(name+'_restore')
            db.sql(name+'_restore','alter table whatsapp_webhook_events drop constraint whatsapp_webhook_events_payload_digest_ck')
            try:
                db.satisfied(name+'_restore','drizzle/0078_whatsapp_account_identity.sql')
            except ValueError as e:
                need(str(e)=='0078_DRIFT','WRONG_REJECTION')
            else:
                raise RuntimeError('MISSED_0078_DRIFT')
            try:
                db.sql(name, 'select 1/0')
            except ValueError:
                pass
            else:
                raise RuntimeError('ERROR_SWALLOWED')
            print(json.dumps(dict(scope='isolated',version=db.sql(name,'show server_version'),
                plan=db.digest, rehearsed=rehearsal.last,applied=replay,repeated=rerun,
                schema_verifications=4,restored_marker=705,partial_constraint_rejected=1,error_exit_detected=1,
                backup_sha256=digest, production_connections=0)))
        finally:
            run('pg_ctl','-D',tmp/'pg','-m','fast','-w','stop')


if __name__ == '__main__':
    main()
