# Site live link — 2026-10-12

Owner requests a provider-neutral mobile/site linking flow with QR, invitations, delegated permissions, live viewing, recordings and AI/license assessment. Canonical source only; no parallel tenant database or production account changes.

Implemented candidate: migration 0069 links canonical branches to one-time hashed invitations; same-tenant authenticated acceptance with explicit consent; publisher grant distinct from invitation; 15-minute invite and 8-hour maximum session; bounded role-directional WebRTC signaling; scoped revocation and audit. Secret-bearing APIs use POST mutations, and invite secrets use URL fragments. QR is generated locally. Email/SMS/native share open the user's sender application; delivery is not falsely asserted. Browser-camera and supported-browser screen sources are distinct from factory CCTV. Recording, when authorized, downloads on the viewer device; no DVR playback or cloud recording is claimed.

Entry: /monitoring/connect, linked from cameras and warehouses. Source contract exposes supported browser sources and blocked vendor sources with prerequisites. Browser session does not grant access to another phone application. Provider SDK authorization, vendor control/playback, unattended operation, live AI analysis and automatic account upgrade remain unimplemented. No paid action executes from a recommendation. TURN readiness is explicit; cross-network streaming is not guaranteed without configured relay.

Validation: TypeScript and production build PASS; 10 migration contract checks PASS. Ten native PostgreSQL authorization/expiry/replay/signal tests are prepared and pending execution. Local Playwright browser installation failed because the downloaded archive was invalid; alternate isolated browser verification is pending. No live factory connection or production publication claimed yet.

## Continuation: verified relay and authorization

The browser installation blocker was resolved with the already-pulled Playwright 1.56.1 image and matching package. Twelve native PostgreSQL tests, including session-scoped HMAC credentials and denial after expiry/revocation, pass. The previous full 1159-test result belongs to the prior source; a fresh full gate is still required.

Forced TURN over UDP and TCP now transports actual synthetic video between browser pages and creates nonempty client-side recordings. Both clients stop on revocation, and on a stalled authorization channel the local ten-second lease closes media. Tests use a synthetic signaling broker; native database authorization is tested separately. This is not evidence of a real factory camera, a physical iPhone, or two separate physical networks.

The failed first relay run identified an overbroad IPv6 deny range matching public IPv4. The private configuration was backed up and corrected without changing the shared secret, private-peer restrictions or firewall policy. Application publication remains pending.

Six focused invitation-login tests PASS. The central guard previously encoded the invitation fragment into the login query; the site-live-only correction keeps it in per-tab session storage with fifteen-minute expiry and clears it on acceptance. Unrelated return paths are preserved.
