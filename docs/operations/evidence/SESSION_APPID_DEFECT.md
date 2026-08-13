# Session rejection defect — every sign-in method is affected

## Symptom
`POST /api/auth/login` succeeds, sets `app_session_id`, returns
`{"ok":true,"role":"admin","redirectTo":"/admin/platform"}`. The very next
request with that cookie resolves to **no user**:

```
GET /api/trpc/auth.me  ->  {"result":{"data":{"json":null}}}
server log            ->  [Auth] Session payload missing required fields
```

## Root cause
`sdk.createSessionToken` stamps `appId: ENV.appId`, which reads `VITE_APP_ID`.
That variable is unset, so the JWT carries `appId: ""`.

`sdk.verifySession` then requires all three claims to be **non-empty strings**:

```ts
if (!isNonEmptyString(openId) || !isNonEmptyString(appId) || !isNonEmptyString(name)) {
  console.warn("[Auth] Session payload missing required fields");
  return null;
}
```

An empty `appId` fails that check, `verifySession` returns null,
`authenticateRequest` throws, `createContext` swallows it and sets `user = null`.

Decoded token from the live test (base64 payload):
`{"openId":"pwd:tVVWMFfKzs64X40yRyek4N0r8R7HLyNi","appId":"","name":"owner-test@hrb.it.com","exp":1818148209}`

## Why this matters beyond the password path
`server/_core/microsoftOAuth.ts:237` mints its session through the **same**
`sdk.createSessionToken`. So the Microsoft callback produces a token with the
same empty `appId` and it is rejected identically.

That means: even if the Entra client secret were valid tomorrow, Microsoft
sign-in would complete the redirect, set a cookie, and then land the user on a
dashboard that still sees them as anonymous. The `INVALID_CLIENT_SECRET` finding
was hiding a second, independent defect behind it.

This is consistent with the owner's report that nothing works and that repeated
"done" claims never produced a usable console.

## Fix decision
Two options were considered:

1. Set `VITE_APP_ID` in the deployment environment. Rejected as the sole fix: it
   makes correct behaviour depend on an unset-by-default variable, and the
   failure mode is silent — a valid-looking login that produces no session. The
   next environment that misses the variable reproduces the outage exactly.

2. Make the session contract self-consistent: `appId` is metadata about which
   application issued the token, not an authentication factor. A token this
   server signed with its own secret and verified with that same secret is
   authentic regardless of whether the deployment happens to have an app id.
   Treat a missing `appId` as absent metadata, not as a forged token, while
   keeping `openId` mandatory because identity genuinely cannot be absent.

Option 2 is applied, with option 1 still recommended for deployments that use the
OAuth server, because `getUserInfoWithJwt` sends `projectId: ENV.appId` and that
call does need a real value.
