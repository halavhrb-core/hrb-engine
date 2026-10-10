# Coordinator continuation — 2026-10-10

Canonical source: halavhrb-core/hrb-engine / hrb-phase3-orchestration. Production application remains 15db7961a20c3f3543eff5b1290c8b6c3ed5016a.

Resumed the existing uncommitted coordinator candidate; dirty /opt/hrb-engine preserved. Source audits covered 28 specialists: 26 have registered files, market research has no sources, tenant-context correctly refuses platform files. This is file inventory, not semantic validation or business execution.

Added sensitive-path refusal and specialist evidence freshness. Eleven Python isolation/failure/idempotency tests, nine focused TypeScript tests and typecheck passed. Regression: 984 PASS with 163 explicit PostgreSQL skips. Frontend and server bundles built successfully, but were not released.

Recovered the downloaded local model and source-built llama.cpp 781dbc5 for this SSE-only host. GCC8 compatibility patch and filesystem linker flag are recorded. Loopback-only temporary model process loads successfully; first actual planning request timed out at 240 seconds. Compact-prompt retry returned a real 173-token response. Advice was generic and contained duplicate knowledge titles; added a rejection guard and verified it against the captured response. Model availability is proven, planning quality is not approved.

Automatic approval review rejected (1) broadening state permissions to show owner receipts and (2) installing binaries/systemd services and changing the coordinator runtime symlink. Neither rejected action was applied. Persistent model/coordinator services and owner receipt binding remain pending explicit approval. Existing maintenance timer remains separate.

Concrete proposed activation: install the tested binary into /opt/hrb-local-inference/bin, install the coordinator worker into /opt/hrb-coordinator, retain private state mode 0700, install the three supplied systemd units, and enable the loopback model and five-minute coordinator timer. No application release or customer data change is part of that activation. Owner UI binding still requires a separately reviewed private read mechanism; widening directory access is not assumed.

Evidence: ../evidence/COORDINATOR_CONTINUATION_20261010.json.
