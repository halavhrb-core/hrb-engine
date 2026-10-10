# HRB iOS shell

This directory adds a native iOS container to the existing HRB web application without creating a second backend or copying production secrets into the app.

## Fixed identity

- App name: `HRB`
- Proposed bundle identifier: `com.halavhrb.hrb`
- Web source: the canonical HRB build copied from `../../dist/public`
- Remote production API: remains `https://hrb.it.com` through the existing application contracts; this shell does **not** set Capacitor `server.url`.

The bundle identifier must be registered in the organization's Apple Developer account before signing. Do not change it after the App Store Connect record is created unless the release plan is intentionally reset.

## Native capabilities included in the shell

- Camera through `@capacitor/camera`, wired to HRB Smart Capture with browser fallback.
- Push Notifications bridge. Registration is user initiated; the APNs device token is stored server-side against the authenticated tenant/user through `nativeMobile.registerPushDevice`. APNs capability, provisioning and signing credentials must still be enabled before actual notification delivery.
- Deep-link events using the `hrb://` URL scheme.
- Network status events for native connectivity awareness.
- App lifecycle and app information bridge.
- Native HTTP transport rewrites only `/api/*` requests to `https://hrb.it.com` and keeps credentials enabled.
- Native cookie integration plus `WKAppBoundDomains=hrb.it.com` for HRB's server-issued HttpOnly session cookie.

No token, Apple certificate, provisioning profile, API key, client secret, or payment credential belongs in Git.

## Generate locally on macOS

Prerequisites: Node 22+, Xcode 26+, Xcode Command Line Tools.

1. Build the HRB web app at repository root:
   `corepack enable && pnpm install --frozen-lockfile && pnpm check && pnpm test && pnpm build`
2. In this directory:
   `npm install`
3. Verify static configuration:
   `npm run verify:static`
4. Generate/sync iOS:
   `npm run ios:generate`
5. Verify prepared assets:
   `npm run verify:prepared`
6. Open the generated Xcode workspace/project with `npx cap open ios`.

The generated `ios/` directory is intentionally ignored until the Apple Team, signing method, bundle identifier registration, Push Notifications capability, Associated Domains, and privacy review are confirmed. The CI job generates it from source on every relevant change and builds it without code signing.

## Native authentication contract

The native shell keeps local signed web assets and routes only HRB API requests through Capacitor's native HTTP layer. Password/OTP authentication uses the existing server-issued HttpOnly session cookie.

Google/Microsoft federated login is intentionally hidden inside the native shell until Universal Links, provider redirect URIs, and the signed callback path are approved in Apple/Google/Microsoft consoles. The web product keeps those providers unchanged.

## Apple account gate

Before TestFlight:

- Organization Apple Developer Program membership must be active.
- The Account Holder/Admin must register `com.halavhrb.hrb`.
- Create the App Store Connect app record.
- Enable Push Notifications only after the App ID and provisioning profile exist.
- Add Associated Domains only after the production `apple-app-site-association` contract is ready.
- Validate privacy declarations and purpose strings.
- Create signing/provisioning material in Apple-managed or CI secret storage, never in this repository.
- Archive with a currently supported Xcode and upload to TestFlight.

## Payments

Version 1 does not activate Apple Pay or StoreKit purchasing.

HRB is treated as an organization/enterprise SaaS client first: users sign in to an already provisioned organization account. If a future feature sells digital access to an individual inside the app, route it through StoreKit/In-App Purchase where Apple's rules require it. Apple Pay may be added only for eligible physical goods/services or other Apple-Pay-eligible transactions after the payment contract, merchant ID, processor, tax, refund, and reconciliation flows are approved.
