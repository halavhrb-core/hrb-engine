# HRB continuity checkpoint — API routing and n8n audit

Recorded: 2026-08-11
Repository: `halavhrb-core/hrb-engine`
Branch: `hrb-phase3-orchestration`
Production: `https://hrb.it.com`
Server: `HRB705`
Database: PostgreSQL only

## Purpose

This checkpoint prevents future ChatGPT, Codex, n8n, Manus, or human operators from repeating the same diagnosis. Read it after the governing files and before changing proxy, ports, deployment, or AI workflows.

## Evidence supplied by the owner

Sixteen terminal screenshots from HRB705 record the historical incident sequence. They are evidence of commands and outputs at capture time, not proof of current runtime state.

### Proven historical facts

- The canonical backend process reported `NODE_ENV=production`, `PORT=3101`, and `HOST=0.0.0.0`.
- The public frontend returned HTTP 200.
- The protected tRPC request ultimately returned HTTP 401 with `UNAUTHORIZED` / “Please login”; this proves routing reached the protected application and is not a 404 proxy failure.
- PostgreSQL was reported healthy and the backend/frontend systemd services active.
- Caddy ran in Docker as `hrb_caddy`; invoking `caddy` directly on the host failed because the binary was not installed on the host.
- Earlier Caddy routes pointed `/api*`, `/auth*`, `/v1*`, `/docs*`, and `/openapi.json` to port 8001, where the examined API path returned 404.
- The routes were changed to port 3101 and validated inside the Caddy container. Caddy warned only that the file was not formatted.
- An attempted final deployment-parity Bash command failed with a command-substitution syntax error. Therefore that screenshot does not prove local/public/build SHA parity or a completed deployment.
- The old photographed release/head was `1e97d733991c0195a3ef9b9aacaab56d29d92c4c` and the checkout was detached (`BRANCH=`). It is historical and has been superseded by later canonical state recorded in `CURRENT_STATE.md`.

## n8n audit continuity

The connected n8n audit recorded:

- 31 workflows total; 7 published after two unrelated/temporary workflows were unpublished; 24 inactive.
- 162 nodes and 16 credential records were inventoried without exposing secret values.
- OpenAI, DeepSeek, and Claude are wired in the unified router.
- Codex nodes exist but are disabled because the usable OpenAI credential did not expose an applicable Codex model through discovery.
- Gemini is a prepared slot without a credential.
- The public webhook of the unified AI router is disabled and same-owner subworkflow policy is required.
- Three published workflows were observed with saved definitions newer than their published versions: background task manager, completion notifications, and recovery monitor. Treat them as requiring publish-version reconciliation and controlled testing.
- Two workflows (`My workflow 6`, `My workflow 7`) were not manageable through the connector.
- Execution-history and test-pin operations returned tool-not-found. No performance, latency, success-rate, or generation E2E claim may be made without a captured execution receipt.
- No workflow was deleted. Do not repeat deletion or activation work based solely on names.

## Superseding current state

The canonical state already records a newer verified deployment:

- Deployed/checkpoint SHA: `63aa6992bc02821e015cc2f4dc038f93493b999a`.
- PostgreSQL READY, backend/frontend ACTIVE, public HTTP 200, critical routes PASS, and bundle parity PASS were recorded for that deployment.
- Microsoft OAuth and Google browser Maps remain `BLOCKED_EXTERNAL_INPUT` because staged values were malformed. Never guess or expose those values.
- The canonical n8n deployment workflow is `cbTlesFIBQVsClM5`.
- The unified AI router is `BioPezOcHGJVfapm`.

If live GitHub, HRB705, or n8n evidence differs, record the new evidence and explicitly supersede this checkpoint; never silently overwrite history.

## Mandatory resume algorithm

1. Read `AGENTS.md`, `CURRENT_STATE.md`, `HRB_OPERATING_SOURCE.md`, `TASK_LEDGER.json`, and `config/domains.yaml`.
2. Read this checkpoint for any proxy, port, deployment, n8n, or AI-provider task.
3. Resolve the live GitHub head of `hrb-phase3-orchestration`.
4. Resolve HRB705 deployed SHA and compare it to GitHub; a screenshot is insufficient when live access exists.
5. Check the task ledger by `idempotency_key`; resume an existing task rather than creating duplicate work.
6. Distinguish saved n8n definition, published n8n version, and execution receipt.
7. Never report PASS for a test that did not run or for a command that exited with a syntax/tool error.
8. After verified change: test, commit, push without force, deploy only under the standing authorization and gates, verify SHA/health/URL, then update the ledger and current state.
9. Do not use `main`, alternate repositories, alternate domains, MySQL, or untracked production instructions.
