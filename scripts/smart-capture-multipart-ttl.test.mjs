import assert from "node:assert/strict";
import test from "node:test";

import {
  SMART_CAPTURE_MULTIPART_PART_URL_MAX_SECONDS,
  smartCaptureMultipartPartUrlTtlSeconds,
} from "../server/smartCaptureMultipartTtl.ts";

test("caps a long-lived session at the provider maximum", () => {
  const now = Date.parse("2026-10-29T06:00:00.000Z");
  assert.equal(
    smartCaptureMultipartPartUrlTtlSeconds(
      "2026-10-29T07:00:00.000Z",
      now,
    ),
    SMART_CAPTURE_MULTIPART_PART_URL_MAX_SECONDS,
  );
});

test("floors the URL lifetime below the remaining session lifetime", () => {
  const now = Date.parse("2026-10-29T06:00:00.900Z");
  assert.equal(
    smartCaptureMultipartPartUrlTtlSeconds(
      "2026-10-29T06:00:45.100Z",
      now,
    ),
    44,
  );
});

test("returns zero for expired, sub-second, or invalid sessions", () => {
  const now = Date.parse("2026-10-29T06:00:00.000Z");
  assert.equal(
    smartCaptureMultipartPartUrlTtlSeconds(
      "2026-10-29T06:00:00.999Z",
      now,
    ),
    0,
  );
  assert.equal(
    smartCaptureMultipartPartUrlTtlSeconds(
      "2026-10-29T05:59:59.000Z",
      now,
    ),
    0,
  );
  assert.equal(smartCaptureMultipartPartUrlTtlSeconds("not-a-date", now), 0);
});
