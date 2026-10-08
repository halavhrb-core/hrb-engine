# Owner n8n chat recovery — 2026-10-08

Canonical base: 1baf232caa3dfc58ec90d9d6b3f28acb3000739e.

## Live inspection

- Server: server1.hrb.it.com (HRB705). Active release: 047060a58ef4d4bc13eef86af34a3c4937a04232 at /opt/hrb-engine-current.
- /opt/hrb-engine contains @n8n/chat 1.40.3, OwnerN8nChat.tsx and ownerN8nChatProxy.ts in an existing dirty checkout. Originals and unrelated changes were preserved.
- Active release does not contain that dependency or those two files.
- Live process has neither HRB_OWNER_CHAT_N8N_URL nor HRB_OWNER_CHAT_PROXY_SECRET. The canonical environment file has empty entries for both; no secret values were printed.
- Existing general AI router points to loopback /webhook/hrb-ai-task-router. Local n8n 2.42.4 is healthy; read-only workflow inventory returns no rows. This does not establish absence of the owner's cloud Gemini workflows.
- Both cloud HRB n8n connectors return -32603 Internal error. No credential-expiry diagnosis is supported by that response.

## Recovered implementation

Use the existing /admin/agent-console owner surface. Pin the already-installed library version, add Arabic copy and explicit external-processing consent, fetch owner-only configuration status, and load the library only when the conversation starts. Unmount the Vue widget during React cleanup.

The proxy reads action from JSON as @n8n/chat actually sends it. History loads do not require chatInput. Only verified platform-owner cookie sessions are accepted. Sessions are HMAC-scoped by owner; arbitrary client metadata, history and provider selection are not forwarded. Existing external-processing and text privacy gates remain enforced. The 32 KB parser mounts before the general upload parser. Redirects are rejected, upstream errors are normalized, and streaming responses are piped with a deadline and disconnect cancellation.

Authentication contract: configure the existing n8n Chat Trigger with Header Auth using x-hrb-chat-secret matching HRB_OWNER_CHAT_PROXY_SECRET. The secret is not prompt metadata. No production credential was generated or changed. Confirm the actual existing workflow contract before setting these values. Stream mode defaults off until verified; history requires the existing workflow's connected memory.

## Validation

- 18 focused HTTP behavior tests PASS using synthetic mocked upstream responses.
- TypeScript check PASS; production build PASS. Chat chunk is lazy-loaded but large (about 489 KB gzip); existing build size warnings remain.
- Regression: 940 tests PASS, 152 database-dependent tests skipped without a disposable database. This is not a full database gate.
- Frozen pnpm lockfile validation and git diff whitespace check PASS.
- Canonical GitHub CI 37719413556 PASS on code SHA 86e5d141e96590e102e5f27fe0fdf186982b68c6, including full PostgreSQL-backed quality, migration, backup/restore and build steps. Security/tenant/identity workflows also PASS. No real Gemini response, history persistence, signed-in browser acceptance, or production deployment is claimed.

## Remaining execution

Obtain/read the existing cloud Chat Trigger production URL and verify its workflow/model/credential binding through authorized access. Confirm Header Auth and memory, configure the two server values privately, run a synthetic conversation and history/stream test, then complete canonical database/CI/deployment/rollback/parity gates. The failed cloud connector prevents deriving the endpoint from this session. Never substitute a guessed URL or create duplicate Gemini agents.
