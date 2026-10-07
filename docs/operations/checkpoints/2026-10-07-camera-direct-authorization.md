# Direct camera authorization, no setup saves — 2026-10-07

Supersedes mobile metadata-request behavior at f4ca3e4db. Owner requires direct authorization/live view and factory management, with no saved camera requests or video in HRB. Removed the Hik-Connect metadata form; this screen renders without integration query/mutation hooks. Backend beginConnection and saveSetup reject hik_connect before writes. Other provider setup and device inventory remain unchanged.

Official Hikvision reference https://tpp.hikvision.com/products/HC-Integration requires approved developer tools and an API key application. No supported provider adapter, partner approval or camera grant exists in the current source. The direct authorization button is unavailable rather than impersonating an OAuth login. No video, photo, QR, password, SMS or provider token is ingested. Existing historical setup rows are not deleted.

Direct cloud integration is blocked by Hikvision application approval/API key and supported SDK integration. Full factory management is a separate operational journey involving inventory, personnel, production and accounting, not a capability established by CCTV.

Tests and publication pending.
