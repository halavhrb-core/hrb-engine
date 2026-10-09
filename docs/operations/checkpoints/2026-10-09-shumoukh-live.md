# Shumoukh live service continuation — 2026-10-09

Scope: actual factory CCTV inside HRB first, Salla portal/setup failure, accounting read layer, measured smart spatial capture and controlled communications.

## Evidence observed this turn
- GitHub and direct Desktop Commander access to server1.hrb.it.com succeed. Both cloud n8n account workflow inventories return -32603 Internal error.
- Live /api/version reports canonical 3f3665ed686ee67d0fd8bdaa9248a60cda737c9d with canonicalAligned=true. Canonical/security/tenant/identity CI completed successfully.
- Signed-in owner /admin/tenants shows Shumoukh account active, identity under review and operational admission locked. No gate or identity changed.
- Owner Salla setup click navigates to /admin/integrations?connector=salla and displays real setup instructions; it is not merchant authorization.
- go2rtc loopback stream inventory contains zero configured streams.
- Windows bridge remains on 192.168.8.164; Ethernet has only a link-local address, no running iVMS/Hik process was returned. TCP 80/554/8000 to saved recorder 192.168.1.205 all fail from the bridge.
- 13 uploaded photos and representative frames of both videos inspected. Occlusion behind sack/carton stacks is visible. Camera positions, calibrated dimensions, full exterior boundary and equipment nameplates are not established. No exact metric geometry, complete inventory or final blind-spot count is claimed.
- Existing smartCaptureSpatial has capture task planning, confirmation of measurements and AI camera findings. This is source evidence, not real factory E2E.
- Existing factory/business-room source does not constitute verified Daftra synchronization, financial close or WhatsApp procurement receipts.

## Implemented
Added separate official Salla dashboard opening to the catalogue and selected setup, with explicit distinction between portal opening and HRB authorization/synchronization. Existing setup, admission, tenant isolation, credential checks and provider status are preserved.

## Official integration paths researched
Salla: https://docs.salla.dev/421118m0 and official dashboard https://s.salla.sa/.
Hikvision: https://tpp.hikvision.com/products/HC-Integration (partner OpenAPI/JSDecoder) or an authenticated local recorder bridge; no actual accessible camera source yet.
Daftra: https://developers.daftra.com/ documents API/webhook capability; factory account authorization/source linkage is unverified.

## Validation and release
16 focused rendered/routing/navigation tests PASS; repository TypeScript check PASS. Production release pending canonical safe gates. No camera media, financial import, external messages, account permission changes, secret extraction or admission override performed.
