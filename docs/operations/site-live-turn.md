# Site live relay operations

Entry: `/monitoring/connect`. Browser-camera sessions are not vendor CCTV delegation.

The application loads `HRB_SITE_LINK_TURN_SECRET` and comma-separated `HRB_SITE_LINK_TURN_URLS` from a private environment file. Only HMAC-SHA1 session-scoped expiring credentials leave the server. The master secret must never be committed, logged, or returned to a client. Credential lifetime is bounded by the original eight-hour session; revocation denies further app signaling/status and the official clients close through status/lease checks. A previously issued TURN credential is not individually revoked by coturn; do not describe the client lease as server-side TURN revocation.

`config/site-live-turn.example.conf` documents the deployed relay configuration without its secret. Authentication, quotas, allocation lifetime, and private/multicast peer restrictions are retained. Do not use an all-IPv6 deny range: this deployment demonstrated that it also matched the public IPv4 relay. TURN is currently IPv4 UDP/TCP on 3478; TURN-over-TLS on 443/5349 is not configured. Networks blocking those transports remain unverified.

Browser test: `scripts/site-live-browser-test.mjs`. Use the already available `mcr.microsoft.com/playwright:v1.56.1-noble` image and separately installed matching `playwright@1.56.1`. Mount only this candidate source read-only and a private synthetic output directory. Supply a temporary credentials JSON file through `HRB_BROWSER_RELAY_FILE`, select `HRB_BROWSER_TURN_TRANSPORT=udp` or `tcp`; select `HRB_BROWSER_END_MODE=lease` for the stalled-authorization scenario. No production customer session is used. Do not retain credentials beyond the test lifetime or place them in evidence.

Tests demonstrate native synthetic media through the relay and authorization boundaries, not physical-device or carrier-network compatibility. Email/SMS links currently open the user's sending application; delivery is not automatic or verified. Vendor support, historical recorder playback, native-app delegation, AI analysis and paid upgrades remain separate, unverified work.
