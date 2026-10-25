import assert from "node:assert/strict";
import test from "node:test";

import { buildSmartCaptureMultipartStorageKey } from "../server/smartCaptureMultipartStorageKey.ts";

const base = {
  tenantId: "tenant-a",
  captureSessionId: "11111111-1111-4111-8111-111111111111",
  zoneId: "22222222-2222-4222-8222-222222222222",
  taskKey: "overview",
  extension: "jpg" as const,
};

test("successive sessions for the same task cannot reuse an existing object key", () => {
  const first = buildSmartCaptureMultipartStorageKey({
    ...base,
    uploadSessionId: "33333333-3333-4333-8333-333333333333",
  });
  const second = buildSmartCaptureMultipartStorageKey({
    ...base,
    uploadSessionId: "44444444-4444-4444-8444-444444444444",
  });

  assert.notEqual(first, second);
  assert.match(first, /33333333-3333-4333-8333-333333333333\.jpg$/);
  assert.match(second, /44444444-4444-4444-8444-444444444444\.jpg$/);
});

test("resuming one session derives the same key", () => {
  const input = {
    ...base,
    uploadSessionId: "33333333-3333-4333-8333-333333333333",
  };
  assert.equal(
    buildSmartCaptureMultipartStorageKey(input),
    buildSmartCaptureMultipartStorageKey(input),
  );
});

test("the existing tenant, capture, zone and task hierarchy is preserved", () => {
  const key = buildSmartCaptureMultipartStorageKey({
    ...base,
    uploadSessionId: "33333333-3333-4333-8333-333333333333",
  });
  assert.equal(
    key,
    "tenants/tenant-a/smart-capture/11111111-1111-4111-8111-111111111111/zones/22222222-2222-4222-8222-222222222222/overview/33333333-3333-4333-8333-333333333333.jpg",
  );
});

test("tenant separation remains part of the storage key", () => {
  const uploadSessionId = "33333333-3333-4333-8333-333333333333";
  const a = buildSmartCaptureMultipartStorageKey({ ...base, uploadSessionId });
  const b = buildSmartCaptureMultipartStorageKey({
    ...base,
    tenantId: "tenant-b",
    uploadSessionId,
  });
  assert.notEqual(a, b);
  assert.match(a, /^tenants\/tenant-a\//);
  assert.match(b, /^tenants\/tenant-b\//);
});
