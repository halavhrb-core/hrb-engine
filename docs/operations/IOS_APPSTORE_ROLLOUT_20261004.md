# HRB iOS / App Store rollout gate — 2026-10-04

## Canonical baseline

This rollout started from `hrb-phase3-orchestration` commit:

`2297386dbb9da4d491a5338a7be2f2b7b5253607`

The iOS branch was then synchronized with canonical commit:

`437885ef4d62451ace34550355ec1db48f6df10e`

At rollout start, production was still serving the immediately preceding commit `36418045ce257168cc1041c44649938f862fea4f`. Therefore `canonicalAligned=false` is a truthful readiness signal, not something to hide. Production must only be advanced after the canonical source gates pass.

## Release sequence

1. Prove the canonical source with root typecheck/tests/build and iOS shell CI.
2. Deploy the exact approved canonical SHA using the existing safe deployment path.
3. Confirm `/api/version` returns the deployed SHA and `canonicalAligned=true`.
4. Confirm `/ready` is healthy for the hard dependencies.
5. Generate the native iOS project from the same approved web artifact.
6. Register the organization bundle ID `com.halavhrb.hrb` in Apple Developer.
7. Apply signing, Push Notifications capability, and provisioning outside Git.
8. Run iPhone functional tests: login/session, tenant switching, Smart Capture camera/upload, deep links, network transitions, push registration, logout/cache isolation.
9. Archive with supported Xcode and upload to App Store Connect.
10. Internal TestFlight first; external testing only after beta review requirements are complete.
11. Submit to App Review only after privacy, account deletion/support, screenshots, metadata, review credentials, and incident/rollback procedures are ready.

## App Store minimum-functionality defense

The iOS build must not be a remote website wrapper. The shell packages the approved local HRB web artifact and adds native camera integration used by Smart Capture, APNs integration, deep-link handling, native network status, and app lifecycle integration. Additional native value should be added before public review where it materially improves an HRB workflow.

## Native API/session gate

- Local Capacitor assets remain the UI source; production is not loaded through `server.url`.
- Only relative `/api/*` requests are rewritten to `https://hrb.it.com` in native mode.
- Capacitor native HTTP + native cookies are enabled and the iOS project carries `WKAppBoundDomains=hrb.it.com`.
- Password and email OTP are the first native sign-in methods.
- Google/Microsoft OAuth is kept off inside the native shell until Universal Links and provider callbacks are registered and device-tested.
- A successful Xcode compile is not sufficient: TestFlight requires a real-device login/session/termination/relaunch test before release.

## Payment decision

The first iOS release does not enable a purchase button.

Default commercial model for this rollout: organization/enterprise SaaS access, where the organization is provisioned outside the app and authorized users sign in. StoreKit/In-App Purchase is added if HRB later sells digital functionality directly to individual iOS users and Apple's rules require it. Apple Pay is reserved for eligible physical goods/services or other qualifying payment flows after merchant/processor/legal/accounting contracts are complete.

## Fail-closed rules

- Never commit Apple certificates, provisioning profiles, App Store Connect private keys, merchant certificates, APNs keys, OAuth client secrets, or production tokens.
- Do not set Capacitor `server.url` to production; ship the approved local web artifact.
- Do not upload an App Store build from a dirty tree or a SHA different from the accepted canonical SHA.
- Do not make `canonicalAligned` true by weakening the check. Alignment is achieved by deploying the approved canonical commit.
- Do not enable Push/Apple Pay/IAP until the corresponding Apple capability and backend contract are verified.
