# Madar tenant agents

Task HRB-MADAR-TENANT-AGENTS-20261227 is a release candidate.
The feature is scoped to the Business advisor. The customer flow uses local
handlers for choosing permitted commands, checking service readiness and
preparing an equipment repair request for review. It sends no technician
messages, saves no drafts and grants no additional permissions.

## Verification

The 38 focused Node 24 tests passed locally.

```sh
node --test apps/business/tenant-agent-routing.test.mjs apps/business/madar-service-status.test.mjs
```

Run the full Business build before promotion. After deployment, check the
served version and the advisor with and without equipment access. Verify
that a camera outage produces a draft, a login failure returns a service
check and a draft never creates a saved order or external message.
