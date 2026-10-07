# Mobile camera connection entry — 2026-10-07

Canonical base: 2a8bda561aa81076832d36f6c4e55c834b31a1a9. Same repository, detached worktree; no parallel branch, database or login system.

User confirmed six live channels in Hik-Connect over 5G; channels 04 and 08 show NO VIDEO. This is user-supplied live-view evidence, not an HRB video receipt.

The old /opt/hrb-engine checkout contains an obsolete static camera placeholder. Current canonical camera page already persists tenant-bound device metadata. The new mobile button opens the existing guarded integration setup with hik_connect selected. It reuses integrations.getSetup/saveSetup, tenant-scoped integration_registry and append-only audit. Only a non-secret alias/model is saved; no provider credential, serial, QR, media or stream URL is collected. No new endpoint or schema is needed.

Hik-Connect provider integration is not implemented or authorized by this change. Saving a request does not link live video, create an OAuth grant, mark a device ACTIVE, or grant an assistant app access. Official provider prerequisites are available from the setup screen. Provider adapter and independently verified live playback remain required.

Validation: TypeScript PASS, production build PASS, PostgreSQL static contract PASS. Full local suite: 905 PASS, 147 DB-dependent skips, no failures. The new persistence/tenant isolation test is included in the skipped database suite; native persistence is not yet evidenced. UI reuses the already-deployed server API, but rendered mobile interaction remains unverified.

Implementation pushed to canonical branch as a260ea562. Automatic approval review rejected the production deploy command: it required explicit production-deployment authorization for this turn despite repository standing authorization. No workaround or production mutation attempted. Live release remains e763ab308. Source is ready for review; the button is not published. After owner approval, run canonical preflight including disposable database tests, then verified deployment with rollback and public bundle checks. This publication will add a setup-request button only; actual Hik-Connect streaming still requires provider integration.

Owner update at 2026-10-07 10:45 Asia/Riyadh: explicitly authorized production publication and clarified that camera setup is for managing subscriber business sites, not warehouse-only. Camera UI copy now explicitly covers factory, shop, warehouse and branches. Existing tenant/site isolation remains in force. Provider live streaming is still a separate unmet integration requirement. Canonical safe deployment is authorized for this feature after required gates.
