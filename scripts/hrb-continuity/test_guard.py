import datetime as dt
import multiprocessing as mp
import pathlib
import tempfile
import unittest
from guard import Guard,tick,round_lock,execute_provider

T=1797733200
D="a"*64

def reserve(args):
    path,i=args
    g=Guard(path)
    return g.reserve_cloud(str(i),"batch",T,T-1,T+1000,0,0,True)

def plan():
    def p(name,family="local"):
        return {"name":name,"family":family,"argv":["not-used"]}
    return {"start":T-1,"end":T+1000,"job":{"id":"issue-99","source_sha":"a"*40,"stages":{
        "spec":[p("gemini","google"),p("local-spec")],
        "build":[p("codex","openai"),p("local-builder")],
        "test":[p("tests")],
        "review":[p("same-family","local"),p("claude","anthropic")]}}}

class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=pathlib.Path(self.tmp.name)
        self.path=self.root/"guard.db"
        self.g=Guard(self.path)
        self.lock=self.root/"run.lock"
    def tearDown(self):
        self.g.db.close()
        self.tmp.cleanup()
    def test_unknown_budget_denies(self):
        self.assertEqual(self.g.reserve_cloud("1","batch",T,T-1,T+1000,None,0,True),"CLOUD_DENIED_UNVERIFIED")
    def test_disabled_denies(self):
        self.assertEqual(self.g.reserve_cloud("1","batch",T,T-1,T+1000,0,0,False),"CLOUD_DENIED_UNVERIFIED")
    def test_reservation_idempotence_and_cap(self):
        self.assertEqual(self.g.reserve_cloud("1","batch",T,T-1,T+1000,499,0,True),"RESERVED")
        self.assertEqual(self.g.reserve_cloud("1","batch",T,T-1,T+1000,499,0,True),"DUPLICATE_DENIED")
        self.assertEqual(self.g.reserve_cloud("2","batch",T,T-1,T+1000,499,0,True),"CAP_REACHED")
    def test_daily_cap(self):
        self.assertEqual(self.g.reserve_cloud("2","batch",T,T-1,T+1000,0,500,True),"CAP_REACHED")
    def test_atomic_500_concurrent(self):
        with mp.Pool(8) as pool:
            results=pool.map(reserve,[(str(self.path),i) for i in range(520)])
        self.assertEqual(results.count("RESERVED"),500)
        self.assertEqual(results.count("CAP_REACHED"),20)
    def test_no_overlap(self):
        with round_lock(self.lock):
            self.assertEqual(tick(self.g,plan(),self.lock,T)["status"],"BUSY")
    def test_empty_and_expired(self):
        self.assertEqual(tick(self.g,{"start":T-1,"end":T+1},self.lock,T)["status"],"QUEUE_EMPTY")
        self.assertEqual(tick(self.g,plan(),self.lock,T+1000)["status"],"WINDOW_CLOSED")
    def test_failover_and_independent_review(self):
        names=[]
        def executor(p,timeout):
            names.append(p["name"])
            return ("UNAVAILABLE",None) if p["name"] in {"gemini","codex"} else ("PASS",D)
        result=tick(self.g,plan(),self.lock,T,executor)
        self.assertEqual(result["status"],"LOCAL_STAGES_PASS_PR_CANDIDATE_ONLY")
        self.assertEqual(names,["gemini","local-spec","codex","local-builder","tests","claude"])
        self.assertFalse(result["publication"])
        self.assertEqual(tick(self.g,plan(),self.lock,T+1,executor)["status"],result["status"])
        self.assertEqual(len(names),6)
    def test_resume_after_blocked_stage(self):
        def first(p,t):
            return ("FAILED",None) if p["name"] in {"codex","local-builder"} else ("PASS",D)
        self.assertEqual(tick(self.g,plan(),self.lock,T,first)["stage"],"build")
        names=[]
        def next_(p,t):
            names.append(p["name"]);return "PASS",D
        self.assertEqual(tick(self.g,plan(),self.lock,T+1,next_)["status"],"LOCAL_STAGES_PASS_PR_CANDIDATE_ONLY")
        self.assertNotIn("gemini",names)
    def test_provider_three_attempts_then_alternate(self):
        for _ in range(3):
            self.assertTrue(self.g.admit_attempt("j","build","p"))
        self.assertFalse(self.g.admit_attempt("j","build","p"))
        self.assertTrue(self.g.admit_attempt("j","build","alternate"))
    def test_actual_missing_executable(self):
        self.assertEqual(execute_provider({"argv":["/nonexistent/hrb-tool"]},1),("UNAVAILABLE",None))
    def test_invalid_receipt(self):
        self.assertEqual(execute_provider({"argv":["/bin/echo","not-json"]},1),("INVALID_RECEIPT",None))
    def test_actual_process_receipt(self):
        import hashlib,json
        artifact=self.root/"artifact.txt"
        artifact.write_text("synthetic test output")
        digest=hashlib.sha256(artifact.read_bytes()).hexdigest()
        self.assertEqual(execute_provider({"argv":["/bin/echo",json.dumps({"verdict":"pass","artifact_sha256":digest})],"artifact_path":str(artifact)},1),("PASS",digest))
    def test_self_report_without_matching_artifact_is_rejected(self):
        import json
        artifact=self.root/"wrong.txt"
        artifact.write_text("not the claimed result")
        self.assertEqual(execute_provider({"argv":["/bin/echo",json.dumps({"verdict":"pass","artifact_sha256":D})],"artifact_path":str(artifact)},1),("ARTIFACT_DIGEST_MISMATCH",None))
if __name__=="__main__":
    unittest.main()
