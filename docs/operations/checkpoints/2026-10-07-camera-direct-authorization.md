# Direct camera authorization, no setup saves — 2026-10-07

Supersedes mobile metadata-request behavior at f4ca3e4db. Owner requires direct authorization/live view and factory management, with no saved camera requests or video in HRB. Removed the Hik-Connect metadata form; this screen renders without integration query/mutation hooks. Backend beginConnection and saveSetup reject hik_connect before writes. Other provider setup and device inventory remain unchanged.

Official Hikvision reference https://tpp.hikvision.com/products/HC-Integration requires approved developer tools and an API key application. No supported provider adapter, partner approval or camera grant exists in the current source. The direct authorization button is unavailable rather than impersonating an OAuth login. No video, photo, QR, password, SMS or provider token is ingested. Existing historical setup rows are not deleted.

Direct cloud integration is blocked by Hikvision application approval/API key and supported SDK integration. Full factory management is a separate operational journey involving inventory, personnel, production and accounting, not a capability established by CCTV.

Published debb7dc215221fe83a7f406fba62c6fbccf272e7 at 2026-10-07T08:09:36Z after 1053/1053 tests passed with disposable PostgreSQL. Typecheck/build/schema/backup/service/public bundle/isolation gates passed. Public authorization component chunk is HTTP 200 with exact hash parity. UI rendering test proves no form/inputs and no tRPC provider required on the direct camera panel; native tests prove both manual saving and metadata handoff are rejected without rows or external calls. No real provider OAuth, camera live playback or factory E2E operation was verified.

Both n8n account connectors returned -32603 Internal error for filtered camera workflow/credential metadata searches. Existing provider credentials elsewhere therefore remain unverified, rather than proved absent. The official partner application approval/key and SDK adapter are not available to this execution.

Evidence: ../evidence/CAMERA_DIRECT_RELEASE_20261007.json.
