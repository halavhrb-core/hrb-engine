# Madar owner conversation

## Task ledger

Task ID and idempotency key: elias-single-chat-20261227
Parent task: elias-main-20261227
Scope: Business owner console
State: source ready for review, live owner verification pending

## Current state

The owner console starts with one Arabic conversation. The operator
tools remain available under a collapsed heading. The external assistant
link appears only as an optional recovery path. A status read is not a
message. The first approved request sends only the fixed chat check.
The page requires an integration reply and a separate check report before
showing a connected state. Do not treat a page load as a working chat.

The interface keeps messages in memory until the owner leaves the page.
It never imports, merges or deletes previous conversations. Unconfirmed
requests are not resent. No backend, role or tenant access change.

Local verification on Node 24: 82 tests passed in the focused Business
fixture, including the five new cases. Ten isolated React scenarios passed
with a simulated DOM and transport. The assistant answered the short check
and the full chat check separately. This is not a full build or a browser
test of a signed-in owner in production.

The previous service build was still live during this check. Before
release, verify the private runtime configuration in Doha and run the
normal build and promotion checks. Confirm one in-app report from a
signed-in owner and a subsequent normal reply. Confirm a tenant cannot
open the private conversation. Do not put deployment credentials or
private workspace links in this repository.
