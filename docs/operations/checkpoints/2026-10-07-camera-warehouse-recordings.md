# Warehouse camera streaming, recording and support — 2026-10-07

## Latest owner instruction
The owner explicitly requests live video inside the Shomoukh Al Wadi warehouse in HRB, tenant/factory control of streaming, recording, saving and historical playback, plus support for faults, services and operational requests. This supersedes the earlier no-media-saving preference. Existing phone-number-based Hik-Connect ownership must remain with the customer. Camera access for HRB support must require a separate scoped, revocable tenant approval; it must not create standing commercial auditing authority.

## Implemented in this continuation
- Corrected camera and Hik-Connect setup copy/catalog to the latest recording requirement without claiming enabled streaming or recording.
- Added warehouse, camera and integration-screen links to the existing tenant support route.
- Camera links prefill the existing customer support form as INTEGRATION; the user reviews/edits/submits via the existing tenant-scoped createCase. Navigation sends no case and grants no support session.
- Existing incident/usage/integration/feature request options, temporary scoped session approval and revocation remain intact.
- No new provider endpoint, credential collection, media transfer, database schema or parallel service was invented.

## Actual connectivity evidence
- Windows bridge IPv4 192.168.8.164; prior recorder address 192.168.1.205.
- TCP 80, 554 and 8000 to the recorder timed out from Windows (2026-10-07T08:23:17.280Z) and from the HRB server.
- Existing local monitor requires nvr-credential.clixml, which is not present in its directory; latest monitor status was WAITING_LOCAL_AUTH. It subscribes to ISAPI events, not a browser video player.
- iVMS device stores were inspected only for format/schema availability; they are not plaintext SQLite. No password extraction or decryption attempted.
- Source has no verified Hik-Connect streaming adapter. n8n inventory remains unverified after connector errors.
- Automatic approval review rejected a broad production environment-file scan because it could access unrelated secrets. That scan was not performed or bypassed.

## Official provider path
https://tpp.hikvision.com/products/HC-Integration documents partner OpenAPI access, API-key application and approved developer tools. WASM/JSDecoder enables browser live view and playback from local/cloud recordings over P2P. This is provider capability, not evidence of this tenant's authorization or recorder compatibility. The current phone account is not to be replaced or assumed API-authorized.

## Completion evidence required
Actual authorized video inside the warehouse, real per-tenant access rejection, supported recording/save and old-recording playback, controls supported by the recorder, and a customer-initiated scoped support journey. Current status is STREAM_BLOCKED_SOURCE_ACCESS, not a completed connection.

## Source validation
12 focused rendered/policy/security tests passed; TypeScript passed. Production release gates pending.

## Verified publication
Published d9a60dddc6b9df24bbfc3851f3fab0fb830089bb; 1053/1053 full isolated PostgreSQL tests, typecheck, build, schema/backup/service gates passed. Public warehouse, camera, support and integrations asset hashes exactly match the release. No live video or recording success is claimed; signed-in mobile ticket submission was not executed. See ../evidence/CAMERA_WAREHOUSE_RELEASE_20261007.json.
