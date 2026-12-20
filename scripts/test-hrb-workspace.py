import importlib.util
import json
import math
import pathlib
import unittest

spec = importlib.util.spec_from_file_location("hrb_workspace", pathlib.Path(__file__).with_name("hrb_workspace.py"))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)


class WorkspaceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = pathlib.Path(__file__).parents[1]
        cls.workspace = json.loads((cls.root / "config/orchestration-workspace.json").read_text())
        cls.agents = {"agents": [
            {"id": "coordinator", "domain": "coordinator"},
            *[
                {"id": item["agent_id"], "domain": item["scope"]}
                for item in cls.workspace["specialists"]
            ],
        ]}

    def test_one_workspace_and_one_coordinator(self):
        result = m.validate_workspace(self.workspace, self.agents)
        self.assertEqual(result["workspace_id"], "hrb-core")
        self.assertEqual(result["coordinator_count"], 1)

    def test_components_are_linked_one_by_one(self):
        result = m.validate_workspace(self.workspace, self.agents)
        self.assertEqual(result["component_count"], 8)
        self.assertEqual([x["sequence"] for x in self.workspace["components"]], list(range(1, 9)))

    def test_linked_repository_files_exist_and_are_hashed(self):
        result = m.validate_workspace_links(self.workspace, self.root)
        self.assertEqual(result["branch"], "work/hrb-24-e2e-20261014")
        self.assertEqual(result["verified_file_count"], 5)
        paths = {item["component_id"]: item["path"] for item in result["verified_files"]}
        self.assertEqual(
            paths["orchestrator-state"],
            "docs/operations/evidence/HRB_24_TASK_ORCHESTRATOR_20261013.json",
        )
        self.assertTrue(all(len(item["sha256"]) == 64 for item in result["verified_files"]))

    def test_missing_linked_file_is_rejected(self):
        value = json.loads(json.dumps(self.workspace))
        value["components"][2]["link"] += ".missing"
        with self.assertRaisesRegex(ValueError, "COMPONENT_LINK_MISSING"):
            m.validate_workspace_links(value, self.root)

    def test_blob_branch_and_path_escape_are_rejected(self):
        value = json.loads(json.dumps(self.workspace))
        value["components"][2]["link"] = value["components"][2]["link"].replace(
            "work/hrb-24-e2e-20261014", "main"
        )
        with self.assertRaisesRegex(ValueError, "COMPONENT_BLOB_REF_DENIED"):
            m.validate_workspace_links(value, self.root)
        value = json.loads(json.dumps(self.workspace))
        value["components"][2]["link"] = (
            "https://github.com/halavhrb-core/hrb-engine/blob/"
            "work/hrb-24-e2e-20261014/%2e%2e/private"
        )
        with self.assertRaisesRegex(ValueError, "COMPONENT_PATH_DENIED"):
            m.validate_workspace_links(value, self.root)

    def test_duplicate_component_is_rejected(self):
        value = json.loads(json.dumps(self.workspace)); value["components"][1]["id"] = "repository"
        with self.assertRaisesRegex(ValueError, "DUPLICATE_COMPONENT"):
            m.validate_workspace(value, self.agents)

    def test_component_links_require_exact_approved_origins(self):
        allowed = [
            "https://github.com/halavhrb-core/hrb-engine/pull/76",
            "https://hrb.it.com/api/version",
        ]
        for link in allowed:
            value = json.loads(json.dumps(self.workspace))
            value["components"][0]["link"] = link
            with self.subTest(link=link):
                self.assertTrue(m.validate_workspace(value, self.agents)["valid"])

        denied = [
            "https://hrb.it.com@evil.example/collect",
            "https://hrb.it.com.evil.example/collect",
            "https://github.com@evil.example/halavhrb-core/hrb-engine/",
            "https://github.com/halavhrb-core/hrb-engine.evil/tree/main",
            "https://github.com/another/repository/tree/main",
            "http://hrb.it.com/api/version",
            "https://hrb.it.com:8443/api/version",
            "https://hrb.it.com/api/version?redirect=https://evil.example",
            "https://hrb.it.com/api/version#fragment",
        ]
        for link in denied:
            value = json.loads(json.dumps(self.workspace))
            value["components"][0]["link"] = link
            with self.subTest(link=link), self.assertRaisesRegex(
                ValueError, "UNAPPROVED_COMPONENT_LINK"
            ):
                m.validate_workspace(value, self.agents)

    def test_specialists_require_a_real_boundary_not_a_count_target(self):
        value = json.loads(json.dumps(self.workspace)); value["specialists"][0]["reason"] = "MORE_AGENTS"
        with self.assertRaisesRegex(ValueError, "SPECIALIST_JUSTIFICATION_REQUIRED"):
            m.validate_workspace(value, self.agents)
        value = json.loads(json.dumps(self.workspace)); value["policy"]["target_agent_count"] = 29
        with self.assertRaisesRegex(ValueError, "AGENT_COUNT_TARGET_DENIED"):
            m.validate_workspace(value, self.agents)

    def test_ai_is_advisory_and_cannot_expand_privilege_or_write(self):
        with self.assertRaisesRegex(ValueError, "AI_ACTION_DENIED"):
            m.route_work({"mode": "AI_ASSISTED", "action": "DEPLOY", "external_processing_approved": True})
        routed = m.route_work({"mode": "AI_ASSISTED", "action": "ANALYZE", "external_processing_approved": True})
        self.assertFalse(routed["business_execution"])
        self.assertFalse(routed["permission_expansion"])

    def test_ai_denied_actions_are_canonicalized_before_policy_check(self):
        variants = [
            "deploy",
            " DEPLOY ",
            "send-message",
            "Send Message",
            "publish-content",
            "ＣＵＳＴＯＭＥＲ＿ＷＲＩＴＥ",
        ]
        for action in variants:
            with self.subTest(action=action), self.assertRaisesRegex(ValueError, "AI_ACTION_DENIED"):
                m.route_work({
                    "mode": "AI_ASSISTED",
                    "action": action,
                    "external_processing_approved": True,
                })

        routed = m.route_work({
            "mode": "AI_ASSISTED",
            "action": " analyze-source ",
            "external_processing_approved": True,
        })
        self.assertEqual(routed["action"], "ANALYZE_SOURCE")

    def test_ai_requires_explicit_external_processing_approval(self):
        with self.assertRaisesRegex(ValueError, "AI_APPROVAL_REQUIRED"):
            m.route_work({"mode": "AI_ASSISTED", "action": "ANALYZE"})

    def test_queue_claim_is_priority_idempotent_and_owner_leased(self):
        queue = [
            {"idempotency_key": "b", "priority": 20, "status": "PENDING"},
            {"idempotency_key": "a", "priority": 10, "status": "PENDING"},
        ]
        claimed, receipt = m.claim_work(queue, "owner-1", 1000, 60)
        self.assertEqual(receipt["idempotency_key"], "a")
        self.assertEqual(receipt["lease_owner"], "owner-1")
        renewed = m.heartbeat_work(claimed, "a", "owner-1", 1020, 60)
        self.assertEqual(renewed[1]["lease_expires_at"], 1080)
        with self.assertRaisesRegex(ValueError, "LEASE_OWNER_OR_EXPIRY_MISMATCH"):
            m.heartbeat_work(claimed, "a", "owner-2", 1020, 60)

    def test_pending_work_can_be_claimed_without_double_claim(self):
        queue = [{"idempotency_key": "a", "priority": 1, "status": "PENDING", "lease_expires_at": 900}]
        claimed, receipt = m.claim_work(queue, "owner-2", 1000, 60)
        self.assertEqual(receipt["lease_owner"], "owner-2")
        _, second = m.claim_work(claimed, "owner-3", 1020, 60)
        self.assertIsNone(second)

    def test_expired_leased_work_is_recovered_by_a_new_owner(self):
        queue = [{
            "idempotency_key": "a",
            "priority": 1,
            "status": "LEASED",
            "lease_owner": "dead-owner",
            "heartbeat_at": 900,
            "lease_expires_at": 950,
        }]
        claimed, receipt = m.claim_work(queue, "recovery-owner", 1000, 60)
        self.assertEqual(receipt["lease_owner"], "recovery-owner")
        self.assertEqual(receipt["heartbeat_at"], 1000)
        self.assertEqual(receipt["lease_expires_at"], 1060)
        self.assertEqual(claimed[0], receipt)

    def test_active_and_terminal_work_cannot_be_reclaimed(self):
        queue = [
            {
                "idempotency_key": "active",
                "priority": 1,
                "status": "LEASED",
                "lease_owner": "owner-1",
                "lease_expires_at": 1060,
            },
            {"idempotency_key": "done", "priority": 2, "status": "COMPLETED"},
        ]
        unchanged, receipt = m.claim_work(queue, "owner-2", 1000, 60)
        self.assertIsNone(receipt)
        self.assertEqual(unchanged, queue)

    def test_malformed_lease_and_unbounded_heartbeat_are_rejected(self):
        malformed = [{"idempotency_key": "a", "status": "LEASED", "lease_expires_at": "expired"}]
        with self.assertRaisesRegex(ValueError, "INVALID_LEASE"):
            m.claim_work(malformed, "owner-2", 1000, 60)
        active = [{
            "idempotency_key": "a",
            "status": "LEASED",
            "lease_owner": "owner-1",
            "lease_expires_at": 1060,
        }]
        with self.assertRaisesRegex(ValueError, "INVALID_LEASE"):
            m.heartbeat_work(active, "a", "owner-1", 1000, 3601)

    def test_nonfinite_times_and_unbounded_owners_cannot_poison_leases(self):
        queue = [{"idempotency_key": "a", "priority": 1, "status": "PENDING"}]
        for owner in [" ", "owner/escape", "x" * 129]:
            with self.subTest(owner=owner), self.assertRaisesRegex(ValueError, "OWNER_REQUIRED"):
                m.claim_work(queue, owner, 1000, 60)
        for now_epoch in [math.nan, math.inf, -math.inf, -1]:
            with self.subTest(now_epoch=now_epoch), self.assertRaisesRegex(
                ValueError, "INVALID_LEASE"
            ):
                m.claim_work(queue, "owner-1", now_epoch, 60)

        for expires_at in [math.nan, math.inf, -math.inf, -1]:
            poisoned = [{
                "idempotency_key": "a",
                "status": "LEASED",
                "lease_owner": "owner-1",
                "lease_expires_at": expires_at,
            }]
            with self.subTest(expires_at=expires_at), self.assertRaisesRegex(
                ValueError, "INVALID_LEASE"
            ):
                m.claim_work(poisoned, "owner-2", 1000, 60)
            with self.subTest(heartbeat=expires_at), self.assertRaisesRegex(
                ValueError, "INVALID_LEASE"
            ):
                m.heartbeat_work(poisoned, "a", "owner-1", 1000, 60)

    def test_stale_heartbeat_cannot_shorten_or_steal_lease(self):
        q = [{
            "idempotency_key": "a", "status": "LEASED", "lease_owner": "owner-1",
            "heartbeat_at": 1000, "lease_expires_at": 1060,
        }]
        with self.assertRaisesRegex(ValueError, "STALE_HEARTBEAT"):
            m.heartbeat_work(q, "a", "owner-1", 900, 60)
        renewed = m.heartbeat_work(q, "a", "owner-1", 1001, 30)
        self.assertEqual(renewed[0]["lease_expires_at"], 1060)
        self.assertEqual(renewed[0]["heartbeat_at"], 1001)

    def test_heartbeat_rejects_ambiguous_duplicate_lease(self):
        q = [{
            "idempotency_key": "a", "status": "LEASED", "lease_owner": "owner-1",
            "heartbeat_at": 1000, "lease_expires_at": 1060,
        }] * 2
        with self.assertRaisesRegex(ValueError, "DUPLICATE_IDEMPOTENCY_KEY"):
            m.heartbeat_work(q, "a", "owner-1", 1001, 60)

    def test_evidence_is_hash_chained_and_high_risk_needs_independent_review(self):
        history = m.append_evidence([], {"task_id": "T21", "risk": "LOW", "status": "PASS"})
        history = m.append_evidence(history, {"task_id": "T21", "risk": "HIGH", "status": "PASS", "independent_review_id": "review-1"})
        self.assertEqual(history[1]["previous_digest"], history[0]["digest"])
        with self.assertRaisesRegex(ValueError, "INDEPENDENT_REVIEW_REQUIRED"):
            m.append_evidence(history, {"task_id": "T21", "risk": "HIGH", "status": "PASS"})

    def test_inline_secret_and_self_training_are_rejected(self):
        value = json.loads(json.dumps(self.workspace)); value["components"][0]["token"] = "bad"
        with self.assertRaisesRegex(ValueError, "INLINE_SECRET_DENIED"):
            m.validate_workspace(value, self.agents)
        value = json.loads(json.dumps(self.workspace)); value["policy"]["self_training"] = True
        with self.assertRaisesRegex(ValueError, "SELF_TRAINING_DENIED"):
            m.validate_workspace(value, self.agents)


if __name__ == "__main__":
    unittest.main()


