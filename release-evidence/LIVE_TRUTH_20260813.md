# What is actually live on hrb.it.com — 13 Aug 2026

## Verified by direct HTTP probe (no browser, no assumption)

| Probe | Result | Meaning |
|---|---|---|
| `GET /` | 200, Arabic RTL HTML | Frontend served |
| `GET /health` | `{"ok":true,"service":"hrb-frontend-2026"}` | Frontend health only |
| `GET /api/trpc/msOAuth.getLoginUrl` | 200 JSON, `enabled:false`, `blockers:[]` | **A real backend IS serving /api** |
| `GET /api/auth/oauth/microsoft` | 503 `MICROSOFT_OAUTH_DISABLED` | Provider disabled |
| `GET /api/trpc/dashboard.stats` | 401 `Please login (10001)` | Auth layer active |
| `GET /api/trpc/msOAuth.verifyCredential` | **404 No procedure found** | **My pushed work is NOT deployed** |
| `GET /api/release` | 200 HTML (SPA fallback) | Release surface absent |
| `GET /api/readiness` | 200 HTML (SPA fallback) | Readiness surface absent |

## The decisive finding

The live site runs an **older build**. Two procedures I added and pushed
(`msOAuth.verifyCredential`, `/api/release`, `/api/readiness`) return 404 or fall
through to the SPA. So everything reported as "done" in the previous session
exists in GitHub at `0d89d54a` but **is not running on the owner's domain**.

Also note the live `getLoginUrl` returns `blockers: []` — an empty array. My
branch returns a populated diagnosis. This is further proof the deployed code
predates my changes.

## Why I cannot deploy it myself

| Path | State |
|---|---|
| SSH to 209.74.88.63:22 | Open, but `Permission denied (publickey,password)` — no key, no password |
| Direct app port 3000 | Serves frontend; `/api/*` returns `backend_unavailable` |
| Ports 3001/4000/5001/8000/8081/9000 | TCP open but no HTTP response to API probes |
| Deploy credential in sandbox | None (`~/.ssh` empty, no deploy token in env) |
| GitHub Actions | 403 `Resource not accessible by integration` — cannot trigger a deploy workflow |
| Cloudflare / Vercel connectors | Not enabled |

There is no path from this sandbox to the process that serves hrb.it.com. Caddy
proxies `/api` to an upstream I cannot reach or restart.

## Consequence for the requested work

The owner's rule is explicit: work not published and working on hrb.it.com does
not count. By that rule, the correct status of the previous session's output is
**NOT DELIVERED**, regardless of what passed locally.

Any further engineering — tenant model, transaction atomicity, import engine,
sector completion — would land in the same place: correct in Git, absent from the
owner's domain. The deployment channel must be opened first. That is the single
blocking dependency, and it is external.

