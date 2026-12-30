# MADAR owner chat UI checkpoint • 2026-12-30

- idempotency_key = elias-composer-c6316a7
- Parent = c6316a7d6a49b3bd3422cacbae78bd4caa6021d7 on hrb-phase3-orchestration (PR 7).
- State at commit = local verification passed. Production requires a successful scoped Doha build, candidate probes and a matching public version receipt.
- Scope = business /admin/agent-console, owner only. Existing service authorization, server, database, office, billing and mail configuration unchanged.
- Owner can inspect connector configuration, choose an enabled specialist, audit a recorded mission's sources, review a photo or a document, and dictate into the draft. No automatic upload, channel test, execution or message. The owner chat protocol remains text only. Browser speech processing is opt-in.
- Checks = 26 local Node tests, strict component type check, isolated Chromium at 320, 390 and 1280 px. Verified physical order, no overflow, native file inputs, local PNG/text/PDF preview, discard, dictation with a synthetic recognizer, agent routing, source audit, permission status, connection gate, disconnect and denied session. All chat requests intercepted locally. Hardware and authenticated delivery not tested.
