# 2026-10-01 — Release identity continuation
Canonical repository: halavhrb-core/hrb-engine; branch: hrb-phase3-orchestration.
Base source: f8d0957ebac80575877ccdb7db8dc361470e5212.

## Verified observations
- Remote Desktop Commander executed read-only commands on server1.hrb.it.com.
- Both connected HRB n8n accounts returned internal errors for workflow search.
- hrb-platform and hrb-frontend were active; public /api/health and /login returned HTTP 200.
- Current link resolved to /opt/hrb-engine-releases/e84fdf0ab61f85e7965d3cac1f9779861be603ae, but Git HEAD inside was 48ea0a4f739ed7c8a4e9264fd10f491082364297.
- That running checkout had modified source and untracked manufacturing source. Therefore the directory label and historical PR receipt do not establish current source parity.
- /opt/hrb-engine had four local commits beyond the observed remote plus uncommitted work. Preserved without reset, checkout or staging. Used the existing clean /root/hrb-engine checkout, fast-forwarded to remote.
- The PR #7 workflow-runs wrapper returned an empty list; this is not a CI PASS and does not establish absence of push-triggered runs.

## Implemented
- Read-only release-identity gate requires expected SHA, actual Git HEAD, repository root, release-directory label and clean source to agree.
- Generated dist/artifacts are excluded from source cleanliness because the canonical pipeline regenerates them. The backend bundle is separately compared against the hash recorded after build before cutover and at final verification.
- Reject in-place rebuilding of the active release before deleting generated files.
- Read previous/final SHA from Git, not the directory label. Switch based on resolved path.
- Gate runs before build and before cutover; a final mismatch remains inside the existing rollback trap.

## Validation
- Native Node tests: 8/8 PASS in scratch and on server1, covering misleading directory names, changed/staged/untracked source, bundle mismatch, symlink resolution and malformed input.
- bash -n scripts/deploy-canonical-safe.sh: PASS.
- Read-only gate on the running release rejected its directory claim with RELEASE_GIT_SHA_MISMATCH.
- No production cutover, database mutation, secret change or external message was performed by this task.
- Automatic approval review rejected a proposed presence-only inspection of live process environment because it contains credentials. The rejected command did not read values; no indirect retry was made.

## Remaining
1. Reconcile and preserve the existing unpublished source before an independently gated production release; require current canonical CI, database/backup gates, clean candidate, exact source identity and runtime receipts.
2. Repair the existing n8n connector access; do not create parallel workflows.
3. SMTP, Google/Microsoft E2E, storage, maps, customer AI, voice, factory onboarding and provider/compliance work remain open; the attachment describes historical configuration, not new verification.
4. Communications remain last; no customer, bank, government or camera data connection is claimed.

Status: IMPLEMENTED_TARGETED_TESTS_PASSED; production parity BLOCKED_EXISTING_RELEASE_DRIFT.

## Canonical push and CI evidence
Code commit b4fd7b163e7560d06ca4cc40e9701a9f94419868 was fast-forward pushed and independently read back through GitHub.
Security CI run 36839385242 failed production dependency audit: pip-audit reported 13 findings for PyJWT 2.13.0; one finding had no fixed version in that output. Its Python collection also printed 40 errors (missing app module and duplicate test basenames). These are observed gate failures, not proven production exploitation.
Canonical run 36839385259 passed workflow-startup, PostgreSQL contract and platform-identity jobs; full quality was still running at the first check.
No production deployment is approved by these partial results. The existing live source drift, security gate and connector failures remain unresolved.
