# HRB Owner Account + Sovereign AI Control Plane — 2026-08-28

## Scope

Additive work on `hrb-phase3-orchestration` only. No `main`, no force push, no provider purchase, no secret disclosure, no real customer-data read/write, no external AI/workforce health check, and no production deployment is performed by this change.

## User experience consolidation

- Extends `/settings` into a self-service account center inspired by the requested mobile account/workspace patterns without cloning third-party branding.
- Adds server-backed theme/language/notification/DND/out-of-office/beta/offline preferences.
- Adds authenticated workspace membership and session/device visibility.
- Adds browser-local file/camera selection that does **not** upload automatically.
- Adds PWA shell caching while explicitly excluding `/api`, auth and OAuth traffic from Service Worker caching.
- Adds support-request capture and non-destructive account-closure **request** flow. No deletion endpoint was added.
- Adds tenant-scoped signature-request drafts. Creating a draft does not send an email or execute a legal signature externally.

## Sovereign control plane

- Extends `/command` with one owner view for registered agents, AI providers, 30-day tokens/cost, connector contract counts and runtime configuration state.
- HRB remains the command and canonical-data authority.
- n8n remains the automation layer.
- Relevance AI is represented only as an optional workforce runtime and remains `NOT_CONFIGURED` until server-side credentials/configuration exist and a health check is explicitly authorized.
- Aperture is represented only as an optional AI gateway/observability layer and remains `NOT_CONFIGURED` until runtime configuration and a health check are explicitly authorized.
- GitHub, Codex, Manus and Tailscale remain separate capabilities; none is falsely marked live based on account existence alone.
- Control-plane responses return capability/configuration state only and never secret values.

## AI usage ledger

Migration `0049_owner_account_and_ai_control_plane.sql` enriches `ai_usage_log` with provider/user/session/agent/workflow/correlation/request-kind attribution fields.

`hrbChatCompletion` records successful and failed gateway attempts into the canonical PostgreSQL usage ledger when a tenant context is supplied. Direct OpenAI/DeepSeek calls use the tenant-configured `cost_per_1k_tokens` value as the **HRB configured cost estimate**. n8n usage is recorded when the router returns usage fields; otherwise tokens/cost remain honestly zero rather than fabricated.

## Truth constraints

- `REAL_DATA_READS=0` for this change.
- `REAL_DATA_WRITES=0` for this change.
- `EXTERNAL_PROVIDER_HEALTH_CHECKS=0` for this change.
- `EXTERNAL_AI_CALLS=0` for this change.
- `PRODUCTION_DEPLOYMENT=0` for this change.
- `ACCOUNT_DELETIONS=0` for this change.
- `TESTS=PENDING_GITHUB_CI` until the new commit is pushed and canonical CI reports a result.

## Known boundary

Legacy multimodal/tool-capable calls through `_core/llm.ts` are not silently rewritten in this change because that API supports tools and media shapes that `hrbChatCompletion` does not yet preserve. They remain a separate migration target. This change does not claim `ALL_AI_CALLS_SINGLE_GATEWAY=PASS` until that compatibility work has executing tests.
