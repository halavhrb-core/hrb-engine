import assert from "node:assert/strict";
import test from "node:test";

import { extractAndScrubSmartCaptureInviteUrl } from
  "../client/src/lib/smartCaptureInviteUrl.ts";

const TOKEN = "A".repeat(43);

test("new fragment invites never enter the HTTP request target", () => {
  const href = `https://hrb.it.com/smart-capture#invite=${TOKEN}`;
  const requestTarget = new URL(href).pathname + new URL(href).search;
  assert.equal(requestTarget, "/smart-capture");
  assert.equal(requestTarget.includes(TOKEN), false);
  assert.deepEqual(extractAndScrubSmartCaptureInviteUrl(href), {
    token: TOKEN,
    cleanPath: "/smart-capture",
  });
});

test("legacy query invites are accepted once and scrubbed before redemption", () => {
  const result = extractAndScrubSmartCaptureInviteUrl(
    `https://hrb.it.com/smart-capture?siteId=site-1&invite=${TOKEN}#photos`,
  );
  assert.equal(result.token, TOKEN);
  assert.equal(result.cleanPath, "/smart-capture?siteId=site-1#photos");
  assert.equal(result.cleanPath.includes(TOKEN), false);
});

test("fragment authority wins when legacy and new invite forms coexist", () => {
  const fragmentToken = "B".repeat(43);
  const result = extractAndScrubSmartCaptureInviteUrl(
    `https://hrb.it.com/smart-capture?invite=${TOKEN}#invite=${fragmentToken}&view=camera`,
  );
  assert.equal(result.token, fragmentToken);
  assert.equal(result.cleanPath, "/smart-capture#view=camera");
  assert.equal(result.cleanPath.includes(TOKEN), false);
});

test("ordinary anchors and unrelated query parameters are preserved", () => {
  assert.deepEqual(
    extractAndScrubSmartCaptureInviteUrl(
      "https://hrb.it.com/smart-capture?siteId=site-1#photos",
    ),
    { token: null, cleanPath: "/smart-capture?siteId=site-1#photos" },
  );
});

test("malformed invite material is still scrubbed for server-side rejection", () => {
  const result = extractAndScrubSmartCaptureInviteUrl(
    "https://hrb.it.com/smart-capture#invite=not-a-valid-token",
  );
  assert.equal(result.token, "not-a-valid-token");
  assert.equal(result.cleanPath, "/smart-capture");
});

test("scrub target cannot become a scheme-relative cross-origin URL", () => {
  const result = extractAndScrubSmartCaptureInviteUrl(
    `https://hrb.it.com//evil.example#invite=${TOKEN}`,
  );
  assert.equal(result.token, TOKEN);
  assert.equal(result.cleanPath, "/evil.example");
  assert.equal(
    new URL(result.cleanPath, "https://hrb.it.com/smart-capture").origin,
    "https://hrb.it.com",
  );
});
