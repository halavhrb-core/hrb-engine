# HRB task 17 — WhatsApp Business inbox

- Task: `HRB-24-TASK-20261014-T17`; task 22 was displaced to finish an active task-17 release-gate recovery.
- Start HEAD: `3ce5787e7bb1e0c9e7f052e754826e34372f1886`
- Code candidate: `220ad830f27970bbe52b7fdda60a5c966ca0a115`
- Result: **PASS for code and exact-SHA CI; BLOCKED for live Meta acceptance and production release.**
- Production changed: no. Customer writes: 0. Outbound messages: 0.

Migration 0071 adds tenant/WABA/phone mapping and a tenant-scoped webhook inbox. Signed Meta message/status events map to an active tenant, are encrypted through the existing AES-GCM boundary, deduplicated by tenant/event ID, and exposed only through the admitted enterprise procedure. Unmapped phones and storage failures fail closed; no automatic send or reply was added.

All exact-SHA workflows passed: Canonical 38501254932 (1285/1285), Security/Tenant 38501255007, Security 38501254913, Playwright 38501254937, Execution Pulse 38501254905, Brand 38501254943. Disposable PostgreSQL evidence proves 8-way concurrent deduplication, cross-tenant event-ID isolation and ciphertext storage.

HRI-008 must connect the official Meta test account/phone, callback and protected secrets, plus the exact authorized recipient/content. Then verify challenge, one signed live event, tenant isolation and exactly one approved delivery receipt. No deployment occurred; review, restore proof, production host and live Meta gates remain open. Historical-only LIVE_SHA: `f9c4804b26b51de636298621d96c6c96de7a24c0`.
