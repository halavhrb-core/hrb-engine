# Project TODO

- [x] Basic homepage layout
- [x] Navigation menu
- [x] Landing page redesign (Hero + Stats + Trust)
- [x] Login page redesign (OTP boxes + password strength + forgot password)
- [x] Upgrade to full-stack (web-db-user)
- [x] Fix fake statistics in Landing Page — fetch from API or show zero/no-data
- [x] Backend: OAuth adapters (Google/Microsoft/Apple) with PKCE, state validation, callbacks
- [x] Backend: OTP service with hash storage, expiry, rate limiting, retry limits, audit log
- [x] Backend: Session management with access/refresh tokens, rotation, revocation
- [x] Backend: RBAC middleware — 3 roles (مدير مفوض شامل, مدير تشغيلي, مدير شاشات رجعية)
- [x] Backend: Audit log for every auth event
- [x] Backend: Protected routes — server rejects unauthorized API calls
- [x] Frontend: Connect OAuth buttons to real backend endpoints
- [x] Frontend: Connect OTP flow to real backend
- [x] Frontend: Connect login to real session/token management
- [x] Frontend: Protected routes with session verification
- [x] Frontend: Redirect to existing Dashboard after successful auth
- [x] Tests: Auth flow tests (login, OTP, OAuth callbacks, session, RBAC)
