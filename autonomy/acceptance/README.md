# Local acceptance evidence

From the repository root run the following commands with Node 24.

```bash
node autonomy/acceptance/verify.mjs
node --test autonomy/acceptance/verify.test.mjs
```

The verifier reads the single pinned `suite.json`, six isolated site patches in `../site-patches`, the sector sources, and the stored receipt in `docs/operations/evidence/autonomy/local-acceptance.json`. It recomputes evidence hashes, test counts, reviewer and preview ordering, per-task source and artifact identities and receipt chains. A changed manifest requires an independent review of the new pin. The verifier does not connect to a server, create a Git commit, or write to n8n. The optional `--issue-local` flag uses exclusive creation and cannot overwrite a receipt.

The nine site chains cover eight site revisions plus the historical office release. The patch bases appear as `base_commit` in the manifest. Apply each patch to its own site repository only. Local tree digests identify the candidate source independently of its base commit. The recorded test times are filesystem timestamps of the original TAP outputs. Browser evidence uses an isolated session and a 390 × 844 viewport. The registry preview uses a synthetic response. The hub tests use simulated transport.

The finance preview used the exact original worker reviewed and tested. A separate build has a different binary digest because of four generated UUID occurrences. The second artifact is recorded separately and never accepted as a replacement. The historical office release compares to the archived artifact.

E2E-23 covers the local agricultural journey using synthetic data and a loopback server, with a 200 response for the authorized scope and 403 for the foreign scope. The sector suite contains 37 tests, including that journey. It does not establish physical capture, production storage, cross-team acceptance or real invoice posting.

CI-76 has no receipt here. Local receipts do not change the cloud development ledger or authorize deployment.
