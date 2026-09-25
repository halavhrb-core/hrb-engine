# WhatsApp Cloud API — test setup (2026-09-25)

State: **source prepared, external Meta registration and live end-to-end verification pending**. No real number or customer message is enabled.

## Meta setup under HRB's corporate identity

1. Sign in to [Meta for Developers](https://developers.facebook.com/apps/) with the organization's authorized account and create a **Business** app with the WhatsApp product. Complete the email/phone confirmation in Meta's own interface using the actual corporate mailbox/phone. Do not enter Meta passwords or OTPs into HRB, GitHub, chat, or a test mail catcher.
2. In WhatsApp API Setup, use Meta's **test phone number** and add only a recipient number you control. Obtain the app ID, WhatsApp Business Account ID, test phone number ID, temporary test access token, and app secret. Do not paste secrets into source.
3. Configure the callback URL `https://hrb.it.com/api/integrations/whatsapp/webhook` **only after the deployed SHA and HTTPS route are verified**. Set a new random verify token in Meta and the server secret store; subscribe to `messages`. Test the challenge and one Meta test event.
4. Store these server-only settings: `WHATSAPP_MODE=test`, `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_GRAPH_VERSION` (a Meta-supported `vN.N`), `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_TEST_RECIPIENTS` (comma-separated E.164 digits, without +), and optionally `WHATSAPP_TEMPLATE_LANGUAGE`. `WHATSAPP_OTP_TEMPLATE` is needed only after Meta approves that template. Never configure a production number in the test recipient list.
5. Exercise the adapter with Meta's sample approved `hello_world` template and an allowed test recipient, then verify Meta's message ID and signed status event. The webhook currently acknowledges signed events without storing messages or automatically replying. A customer conversation and tenant mapping require a separate acceptance stage.

The QR code in the business profile opens a chat with the existing WhatsApp Business number. It is not a Cloud API token, webhook registration, or proof that the number can be used for Cloud API without Meta's onboarding process.

## HRB email OTP test

HRB's existing `server/auth/otp.ts` sends an HRB-issued six-digit code through SMTP and requires a working database and `JWT_SECRET`. For a **local development environment only**, run Mailpit (or an equivalent SMTP catcher) on loopback, set `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `HRB_TEST_SMTP_CAPTURE=true`, and `HRB_TEST_EMAIL_RECIPIENT` to the exact mailbox authorized for this test. With `NODE_ENV=development`, that one recipient may use a local no-auth SMTP catcher; production still requires SMTP credentials. Do not forward real Meta verification email or account recovery codes to the catcher.

The proposed address in the chat contains a space (`HRB 765@jameel.com`) and is not a valid mailbox as written. Confirm its exact spelling privately in the provider account before registration or setting `HRB_TEST_EMAIL_RECIPIENT`.

## Release gate

The branch source includes a signed webhook, test-recipient restricted sender, and a focused regression test. Validate typecheck and tests on the branch head; then obtain deployment authorization required by AGENTS.md before publication. After deployment, verify the exact deployed SHA, public HTTPS callback, Meta challenge, signed test webhook, and one sample outbound test message. Until these receipts exist, label the connection **PENDING**, never ACTIVE.
