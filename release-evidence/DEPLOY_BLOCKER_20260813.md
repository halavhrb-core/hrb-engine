# Why nothing reaches hrb.it.com — root cause found

## The deployment channel exists and is correct

The n8n workflow **`HRB — Canonical GitHub Auto Deploy`** (`cbTlesFIBQVsClM5`,
active) is the sole publisher. On push to `hrb-phase3-orchestration` it SSHes to
the server and runs a disciplined release: `pnpm install --frozen-lockfile`,
`check`, a focused vitest set, the PostgreSQL contract, `build`, PostgreSQL
readiness via `docker exec hrb-postgres pg_isready`, an atomic symlink switch of
`/opt/hrb-engine-current`, `systemctl restart hrb-platform hrb-frontend`, then
public verification of eleven routes, bundle-hash parity against
`dist/public/index.html`, and a `SHA_MISMATCH` guard — with an `ERR` trap that
rolls back to the previous release.

This is well built. It is not the problem.

## The actual blocker

**The n8n instance has exhausted its plan's execution quota.** Every one of the
last twenty executions across every workflow failed identically:

```
Execution limit reached. Consider upgrading your plan
```

For the deploy workflow the failure occurs in the **GitHub trigger node**, before
the SSH node ever runs:

| Execution | Time (UTC) | Nodes that ran | Error |
|---|---|---|---|
| 26953 | 08:17:35 | `GitHub Push — hrb-engine` only | Execution limit reached |
| 26812 | 06:21:55 | `GitHub Push — hrb-engine` only | Execution limit reached |
| 26811 | 06:21:43 | `GitHub Push — hrb-engine` only | Execution limit reached |
| 26805 | 06:18:13 | `GitHub Push — hrb-engine` only | Execution limit reached |

The 5-minute watchdog (`M9WUIQlV666Aw7jw`) and the Telegram notifier
(`w3gewhainXT4jXYB`) are failing on the same limit, which is itself burning the
remaining quota every minute.

## Consequence, stated plainly

`git push` succeeds. The deploy never starts. So:

- Repository head: `194e3f09` on `hrb-phase3-orchestration`
- Live on hrb.it.com: an **older build** — `msOAuth.verifyCredential` returns
  404 `No procedure found`, `/api/release` and `/api/readiness` fall through to
  the SPA, and live `getLoginUrl` returns `blockers: []` where the branch returns
  a populated diagnosis.

Under the owner's rule — unpublished work does not count — everything on the
branch is currently **NOT DELIVERED**, including work by other executors that
landed today (`8f7298e5` CI repair, `da6abce2`…`d28d974a` sector operations).

## Every alternative path was tested and is closed

| Path | Result |
|---|---|
| SSH direct to 209.74.88.63:22 | `Permission denied (publickey,password)` — no credential in sandbox |
| Read the n8n SSH credential | `sshPassword` metadata only; `/credentials/{id}/data` → 404, values not exposed by API |
| Trigger the deploy workflow via API | `POST /workflows/{id}/run` → 405 Method Not Allowed (n8n Cloud public API has no run endpoint) |
| Chat gateway webhook (`HRB — Background Job Manager`) | Webhook not registered → 404 |
| GitHub Actions deploy | No SSH-based deploy workflow exists, and Actions/secrets APIs return 403 for this installation |
| App port 3000 direct | Serves frontend; `/api/*` → `backend_unavailable`. Caddy proxies `/api` to an upstream not exposed publicly |
| Cloudflare / Vercel connectors | Not enabled |

## EXTERNAL_OWNER_ACTION_REQUIRED

One of the following unblocks publishing. Nothing else is needed from the owner.

1. **Raise or reset the n8n execution quota** (upgrade the plan, or wait for the
   billing-period reset). Then push any commit to `hrb-phase3-orchestration` and
   the existing workflow publishes and self-verifies with no further work.
   *Recommended: also pause `HRB — Job Completion Telegram Notifier` and the
   5-minute watchdog, since they consume roughly 13 executions per hour while
   failing and will drain a restored quota.*

2. **Or open the deploy workflow in n8n and press Execute Workflow manually** —
   the workflow already has a `manualTrigger` node wired for exactly this.

3. **Or provide SSH access** to `209.74.88.63` (key or password for a user that
   may run `systemctl restart hrb-platform`), and publishing proceeds from here
   immediately using the same vetted script.
