# Execution supersedes candidate — 2026-10-07 12:20:36Z

Owner explicitly selected application after restore test. Upgrade completed locally: 2.42.4, paired restore/rollback PASS, synthetic isolated execution PASS, live readiness/health/UI and HRB PASS. No production workflows imported or executed. Runtime compose.yml pinned only the image. First cutover comparison failed due to relocated environment/project resolution and safely rolled back; second attempt anchored both comparisons to the existing runtime .env/project, prechecked equality before stopping, then passed. PostgreSQL16 warned compatibility support only; engine was preserved. Backups and sensitive test material remain private on host; stopped isolated test resources preserved. Cloud inventory and true AI gateway/model handoff remain UNKNOWN. See ../evidence/N8N_SECURITY_UPGRADE_20261007.json.

# n8n security audit — 2026-10-07

Base: f27c9ca4f9e4ae2ae7f08b613c961097dbaef552; canonical branch hrb-phase3-orchestration.
Read-only runtime observation on server1.hrb.it.com: hrb-n8n reports 2.29.10, image ID sha256:9cb60554716a0ab11a966e79ed65171e1bbf00b6d262ba12aa119bba22eb6000. Compose uses docker.n8n.io/n8nio/n8n:latest; latest does not prove patched runtime. Live HRB application source is d9a60dddc6b9df24bbfc3851f3fab0fb830089bb; dirty generated files were preserved.

Runtime deployment files: /opt/hrb-stack/n8n/compose.yml and compose.tailscale.yml. Service name n8n; container hrb-n8n; port 127.0.0.1:5678; PostgreSQL backend. Local health returns 200. Public reverse-proxy/Tailscale reachability is not established.

Local database inventory: 0 workflows, 0 active workflows, 0 published versions, 0 executions. No MCP settings keys found; mcp.access.enabled absent; installed McpSettingsService.getEnabled defaults to false when absent. No explicit enable override was observed in the safely inspected environment whitelist. Cached effective state, grants and cloud MCP settings are not verified. Installed MCP validation implementation exists, so the surface must be reconsidered if enabled.

Repository exported workflow: integrations/n8n/workflows/hrb-financial-isolated-staging-verification.json; inactive manual staging check, 8 nodes, no Git, Send-and-Wait, MCP trigger or OAuth-authenticated Chat/Form trigger. Export is not live cloud inventory. Both HRB n8n connector links return -32603; cloud version, workflows, published graph, grants and externally reachable authorization endpoints remain UNKNOWN.

Advisories:
- GHSA-5jr4-xmvf-frmj: runtime version is below patch threshold; local instance MCP persisted default disabled, current exploitable route not demonstrated. This is an instance MCP validation issue, not a condition requiring an MCP workflow node.
- GHSA-728h-pmr2-7cgh: no local workflows/executions or exported Send-and-Wait operation; local approval chain absent at observation. Cloud UNKNOWN.
- GHSA-3qcw-p65v-c7vq: no local workflows using n8nUserAuth Chat/Form triggers; actual authorize route reachability and OAuth client persistence not fully verified. No denial-of-service test performed; ordinary third-party OAuth integrations are not proof of this surface.
- GHSA-x8wx-g24x-3549: no local or exported Git node; installed vulnerable node remains a latent surface for future workflow editors. Cloud UNKNOWN.
None of these advisories may be marked globally NOT_APPLICABLE for HRB.

Candidate: integrations/n8n/compose/security-20261007.yml pins only n8n image to 2.42.4, current stable on 2026-10-07. Append AFTER both existing runtime compose files. Do not copy credentials or database contents into Git. No restart, pull, migration, import, publish, cloud update or production configuration mutation was performed.

Validation: 4/4 Node tests PASS; observed 2.29.10 CLI gate rejects with exit 1; candidate 2.42.4 accepts with exit 0. Runtime docker compose merge PASS: normalized configuration exactly identical after restoring the image field; environment, volumes, ports and networks preserved. These checks do NOT prove successful upgrade, credential decryption, migration or provider handoff.

Release prerequisites:
1. Restore cloud connector inventory and record actual runtime versions on BOTH installations. Inspect saved and active graphs separately, including agent-tool Git nodes and operation sendAndWait. Inspect instance MCP effective state/grants and Chat/Form n8nUserAuth.
2. Back up existing PostgreSQL plus n8n data/encryption-key material privately on host without printing secrets; capture current image digest and both deployment files. Verify restore before migration.
3. Test 2.42.4 against a disposable isolated restored snapshot with outbound network/production triggers blocked. Validate schema migrations, login/credentials and synthetic HRB gateway behavior. No real business execution.
4. During approved cutover, append this override to the existing file list and recreate ONLY n8n, preserving postgres. Verify n8n --version, health/readiness, UI login, safe synthetic gateway receipt, active graph parity and HRB app health.
5. On migration/health failure, restore paired database/data snapshot and previous image together. Image-only downgrade is not a database rollback.
6. Until upgrade, keep local instance MCP disabled, trust-only editor access, and avoid exposing public approval/auth routes. If optional Git is excluded, merge n8n-nodes-base.git into existing NODES_EXCLUDE rather than replacing it. These optional mitigations were not applied.

Sources: https://github.com/n8n-io/n8n/security/advisories/GHSA-5jr4-xmvf-frmj
https://github.com/n8n-io/n8n/security/advisories/GHSA-728h-pmr2-7cgh
https://github.com/n8n-io/n8n/security/advisories/GHSA-3qcw-p65v-c7vq
https://github.com/n8n-io/n8n/security/advisories/GHSA-x8wx-g24x-3549
https://github.com/n8n-io/n8n/releases
