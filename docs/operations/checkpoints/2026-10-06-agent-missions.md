# Agent missions — 2026-10-06

Canonical base: 008ceb2c575bbf573f85f62d2307a4b08e1c1d44; branch hrb-phase3-orchestration. Work isolated from dirty production checkout in a detached worktree of the same repository.

Original 20 source-bound profiles preserved. Added 9 dedicated source profiles; 15 owner-only missions defined. Ran all 15 source existence/hash audits: no missing files. Registry probes: 27 ANSWERABLE, market-research and tenant-context lack verified sources for the probes. ANSWERABLE is excerpt availability, not completed acceptance or live model health.

Gemini analysis slot, Gemini reviewer slot and ChatGPT coordinator slot are preferences only: workflow IDs, current model versions, credentials, actual bindings and scheduling remain UNVERIFIED / NOT_STARTED. Both n8n connector links failed with -32603. Historical router POST returned HTTP 404 not registered; the user's new workflows may use another route. No n8n workflow was modified or activated.

Chat adapter now requires explicit HRB_N8N_AI_ROUTER_URL, carries ordered messages/session/request metadata, screens all outgoing text and rejects empty router answers. Advisor may attempt a configured approved provider before an ACTIVE runtime receipt, while health remains separately reported. Transport/provider tests use synthetic mocks, not production LLM calls.

Gates: 905 tests passed; 146 DB-dependent tests skipped without touching production DB. TypeScript and production build passed. Build emitted chunk-size warnings. No production deployment or scheduler activation occurred. Automatic approval review rejected broad production environment/secret-file inspection; credential content was not read.

Next: restore n8n connector, inventory active workflows, bind verified IDs, run synthetic conversation/context/privacy tests, then start scoped missions and record real execution receipts. Complete isolated DB and deployment/parity gates. Source audits do not inspect rendered home-page font counts or prove end-to-end service completion.
