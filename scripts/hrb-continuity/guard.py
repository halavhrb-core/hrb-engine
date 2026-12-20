#!/usr/bin/env python3
"""HRB continuity admission and bounded stage runner. No Git push or production deploy."""
import argparse
import contextlib
import datetime as dt
import fcntl
import hashlib
import json
import os
import pathlib
import sqlite3
import subprocess
import time
from zoneinfo import ZoneInfo

HARD_CAP = 500
RIYADH = ZoneInfo("Asia/Riyadh")

def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))

class Guard:
    def __init__(self, path):
        self.path = pathlib.Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.db = sqlite3.connect(self.path, timeout=30, isolation_level=None)
        self.db.executescript("""
        PRAGMA journal_mode=WAL;
        PRAGMA synchronous=FULL;
        CREATE TABLE IF NOT EXISTS reservations(
          id TEXT PRIMARY KEY, batch TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS receipts(
          seq INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL, digest TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS provider_attempts(
          job TEXT NOT NULL, stage TEXT NOT NULL, provider TEXT NOT NULL,
          count INTEGER NOT NULL, PRIMARY KEY(job,stage,provider));
        CREATE TABLE IF NOT EXISTS stages(
          job TEXT NOT NULL, stage TEXT NOT NULL, provider TEXT NOT NULL, family TEXT NOT NULL,
          artifact TEXT NOT NULL, PRIMARY KEY(job,stage));
        """)
        os.chmod(self.path,0o600)

    @contextlib.contextmanager
    def transaction(self):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            yield
            self.db.execute("COMMIT")
        except BaseException:
            self.db.execute("ROLLBACK")
            raise

    def reserve_cloud(self, request_id, batch, at, window_start, window_end,
                      observed_account_total=None, observed_daily_total=None, enabled=False):
        """A reservation is spent even when the external request fails.
        Observed account totals must exclude these reservations; otherwise counting them
        twice is conservative. Unknown usage or disabled flag denies all cloud requests.
        """
        if (not enabled or type(observed_account_total) is not int
                or type(observed_daily_total) is not int or observed_account_total < 0
                or observed_daily_total < 0):
            return "CLOUD_DENIED_UNVERIFIED"
        if not window_start <= at < window_end:
            return "WINDOW_CLOSED"
        day = dt.datetime.fromtimestamp(at, RIYADH).date().isoformat()
        with self.transaction():
            if self.db.execute("SELECT 1 FROM reservations WHERE id=?", (request_id,)).fetchone():
                return "DUPLICATE_DENIED"
            batch_used = self.db.execute("SELECT COUNT(*) FROM reservations WHERE batch=?", (batch,)).fetchone()[0]
            day_used = self.db.execute("SELECT COUNT(*) FROM reservations WHERE day=?", (day,)).fetchone()[0]
            if observed_account_total + batch_used >= HARD_CAP or observed_daily_total + day_used >= HARD_CAP:
                return "CAP_REACHED"
            self.db.execute("INSERT INTO reservations VALUES(?,?,?,?)",(request_id,batch,day,at))
            return "RESERVED"

    def receipt(self, event):
        with self.transaction():
            last=self.db.execute("SELECT digest FROM receipts ORDER BY seq DESC LIMIT 1").fetchone()
            payload=canonical({**event,"previous_digest":last[0] if last else "GENESIS"})
            digest=hashlib.sha256(payload.encode()).hexdigest()
            self.db.execute("INSERT INTO receipts(payload,digest) VALUES(?,?)",(payload,digest))
        return digest

    def admit_attempt(self,job,stage,provider):
        with self.transaction():
            row=self.db.execute("SELECT count FROM provider_attempts WHERE job=? AND stage=? AND provider=?",
                                (job,stage,provider)).fetchone()
            if row and row[0]>=3:
                return False
            self.db.execute("""INSERT INTO provider_attempts VALUES(?,?,?,1)
                ON CONFLICT(job,stage,provider) DO UPDATE SET count=count+1""",
                (job,stage,provider))
            return True

    def stage(self,job,stage):
        row=self.db.execute("SELECT provider,family,artifact FROM stages WHERE job=? AND stage=?",(job,stage)).fetchone()
        return dict(zip(("provider","family","artifact"),row)) if row else None

    def finish_stage(self,job,stage,provider,family,artifact):
        with self.transaction():
            self.db.execute("INSERT INTO stages VALUES(?,?,?,?,?)",(job,stage,provider,family,artifact))

@contextlib.contextmanager
def round_lock(path):
    path=pathlib.Path(path)
    path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    with open(path,"a",encoding="utf-8") as fd:
        try:
            fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
            return
        try:
            yield True
        finally:
            fcntl.flock(fd,fcntl.LOCK_UN)

def execute_provider(provider, timeout):
    """Only operator-configured argv. Do not execute issue text, output, or shell expansions."""
    argv=provider["argv"]
    if not isinstance(argv,list) or not argv or any(not isinstance(s,str) for s in argv):
        return "INVALID_CONFIG",None
    if provider.get("cloud",False):
        return "CLOUD_DISABLED",None
    env={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","TZ") if k in os.environ}
    # Do not persist raw provider output or unrestricted error messages.
    try:
        result=subprocess.run(argv,stdin=subprocess.DEVNULL,capture_output=True,
                              timeout=timeout,check=False,env=env)
    except FileNotFoundError:
        return "UNAVAILABLE",None
    except subprocess.TimeoutExpired:
        return "TIMEOUT",None
    except OSError:
        return "EXEC_ERROR",None
    if result.returncode != 0:
        return "FAILED",None
    try:
        value=json.loads(result.stdout)
        digest=value["artifact_sha256"]
        if value["verdict"] != "pass" or not isinstance(digest,str) or len(digest)!=64:
            return "INVALID_RECEIPT",None
        int(digest,16)
        artifact=pathlib.Path(provider["artifact_path"])
        if not artifact.is_file() or artifact.is_symlink():
            return "ARTIFACT_MISSING",None
        if hashlib.sha256(artifact.read_bytes()).hexdigest()!=digest.lower():
            return "ARTIFACT_DIGEST_MISMATCH",None
    except (ValueError,KeyError,TypeError,OSError):
        return "INVALID_RECEIPT",None
    return "PASS",digest.lower()

def tick(guard,plan,lock_path,now=None,executor=execute_provider):
    t=int(time.time()) if now is None else now
    if not plan["start"] <= t < plan["end"]:
        return {"status":"WINDOW_CLOSED"}
    job=plan.get("job")
    if not job:
        return {"status":"QUEUE_EMPTY","cloud_calls":0}
    with round_lock(lock_path) as locked:
        if not locked:
            return {"status":"BUSY","cloud_calls":0}
        # Key contains immutable source commit and id; work on a new SHA is a new job.
        key=job["id"]+":"+job["source_sha"]
        order=["spec","build","test","review"]
        for stage in order:
            if guard.stage(key,stage):
                continue
            for provider in job["stages"].get(stage,[]):
                if stage=="review":
                    builder=guard.stage(key,"build")
                    if not builder or provider["family"]==builder["family"]:
                        continue
                if provider.get("cloud"):
                    continue
                if not guard.admit_attempt(key,stage,provider["name"]):
                    continue
                state,artifact=executor(provider,max(1,min(int(provider.get("timeout",300)),900)))
                event={"job":key,"stage":stage,"provider":provider["name"],"at":t,
                       "status":state,"artifact_sha256":artifact}
                receipt=guard.receipt(event)
                if state=="PASS":
                    guard.finish_stage(key,stage,provider["name"],provider["family"],artifact)
                    break
            else:
                return {"status":"BLOCKED_STAGE","stage":stage,"cloud_calls":0}
        return {"status":"LOCAL_STAGES_PASS_PR_CANDIDATE_ONLY","cloud_calls":0,
                "job":key,"publication":False}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--state",required=True)
    parser.add_argument("--plan",required=True)
    parser.add_argument("--lock",required=True)
    args=parser.parse_args()
    plan=json.loads(pathlib.Path(args.plan).read_text())
    # Explicit fixture plan; a trusted operator must configure adapters separately.
    print(canonical(tick(Guard(args.state),plan,args.lock)))
if __name__=="__main__":
    main()
