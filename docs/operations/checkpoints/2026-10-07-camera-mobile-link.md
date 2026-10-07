# Mobile camera connection entry — 2026-10-07

Canonical base: 2a8bda561aa81076832d36f6c4e55c834b31a1a9. Same repository, detached worktree; no parallel branch, database or login system.

User confirmed six live channels in Hik-Connect over 5G; channels 04 and 08 show NO VIDEO. This is user-supplied live-view evidence, not an HRB video receipt.

The old /opt/hrb-engine checkout contains an obsolete static camera placeholder. Current canonical camera page already persists tenant-bound device metadata. The new mobile button opens the existing guarded integration setup with hik_connect selected. It reuses integrations.getSetup/saveSetup, tenant-scoped integration_registry and append-only audit. Only a non-secret alias/model is saved; no provider credential, serial, QR, media or stream URL is collected. No new endpoint or schema is needed.

Hik-Connect provider integration is not implemented or authorized by this change. Saving a request does not link live video, create an OAuth grant, mark a device ACTIVE, or grant an assistant app access. Official provider prerequisites are available from the setup screen. Provider adapter and independently verified live playback remain required.

Validation and production receipt will be updated after execution.
