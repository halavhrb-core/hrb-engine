# HRB Sites access checks

## 2026-12-15 — ChatGPT Sites anonymous access checks

The standalone `node scripts/hrb-external-check.mjs` checks the public HRB hub HTML, the exact signed-out session contract, and 39 login gates across six private Sites (41 read-only GETs in total). No redirects, session credentials, response bodies in logs, or scheduled polling. Offline fixtures passed 4/4. The separate workflow definition passed the repository startup validator locally. Live results require a completed check run. These checks do not establish authenticated database access, account sharing or device health. No HRB705 deployment.


## Task record

```json
{
  "task_id": "HRB-SITES-ANONYMOUS-20261215",
  "idempotency_key": "hrb-sites-anonymous-20261215",
  "objective": "Confirm the public hub and six Sites enforce the expected anonymous HTTP contracts without using owner credentials.",
  "assigned_executor": "Codex",
  "status": "OFFLINE_TESTS_PASS_LIVE_UNVERIFIED",
  "base_sha": "a855816b31b5a1613f11e335d606883dd5cd8be7",
  "updated_at": "2026-12-15T09:16:35+03:00",
  "completed_steps": [
    "Covered 41 fixed read-only routes across seven Sites, with redirects disabled and no response data in logs.",
    "Passed four synthetic Node tests and the local workflow startup validator."
  ],
  "blockers": [
    "A successful GitHub Actions job is required before claiming live results."
  ],
  "evidence_links": [
    "scripts/hrb-external-check.mjs",
    "scripts/hrb-external-check.test.mjs",
    ".github/workflows/hrb-external-check.yml"
  ],
  "production_changed": false
}
```
