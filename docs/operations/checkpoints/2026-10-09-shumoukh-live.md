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
16 focused rendered/routing/navigation tests PASS; repository TypeScript check PASS. Inactive-release precheck PASS: TypeScript, build, schema, disposable PostgreSQL full tests and backup/schema restore. GitHub Canonical CI 37919934265 and security/tenant/identity checks PASS on application commit 30125995f7c78313850df55e136a6b08fe9270b4. Production release remains blocked by automatic approval review. No camera media, financial import, external messages, account permission changes, secret extraction or admission override performed.

## Additional live readiness evidence
Owner /admin/smart-capture-readiness shows storage configuration present, platform external-image processing enabled, only 1 of 4 active institutions with a configured vision provider, and 0 actual sessions/0 analyzed sessions. No factory session was created or media uploaded to production.

## Provisional engineering decisions from supplied site images
- Sack/carton stacks block visibility; opposite fixed views along receiving and movement aisles need evaluation after measuring stack height and camera mounting positions. A panoramic/multisensor overview can complement these views but cannot see through stock.
- Yard and loading coverage should be mapped separately from indoor aisles. WDR and suitable dust/weather protection are criteria to check against measured lighting and exposure, not final approved model choices.
- A digital receiving/dispatch scale and barcode mapping are needed before converting visible bags/cartons into financial stock quantities. No automatic weight conversion or final item count was made.
- Rotating-machine temperature/vibration sensors are a candidate only after machine nameplates, load and communication protocols are supplied; no exact machine list is established by these images.
Official references: https://newsroom.axis.com/en-gb/article/improve-warehouse-efficiency ; https://pro-av.hikvision.com/mena-en/products/IP-Products/Network-Cameras/Panoramic-Series/ds-2cd6d54g2-izhs--nfc-/ ; https://new.abb.com/service/motion/digital-and-innovation/condition-monitoring-for-rotating-equipment .

## Production approval boundary
Automatic approval review rejected the actual deployment invocation because it can switch the live release, restart services and apply migrations without explicit authorization in this turn. That invocation did not execute. A materially safer HRB_DEPLOY_PRECHECK_ONLY=true invocation is testing an inactive release and a disposable database, without production cutover.
