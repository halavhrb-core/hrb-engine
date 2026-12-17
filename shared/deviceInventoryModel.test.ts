import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCapabilities,
  truthfulDeviceVerification,
} from "./deviceInventoryModel.ts";

test("deduplicates declared capabilities deterministically", () => {
  assert.deepEqual(
    normalizeCapabilities(["MOTION", "LIVE_VIDEO", "MOTION"]),
    ["LIVE_VIDEO", "MOTION"],
  );
});

test("declared ONVIF or RTSP never becomes verified without a timestamped probe", () => {
  assert.deepEqual(
    truthfulDeviceVerification({
      protocolStatus: "UNVERIFIED",
      protocolVerifiedAt: null,
      capabilitySource: "DECLARED",
    }),
    { protocolStatus: "UNVERIFIED", capabilitiesVerified: false },
  );
  assert.deepEqual(
    truthfulDeviceVerification({
      protocolStatus: "VERIFIED",
      protocolVerifiedAt: null,
      capabilitySource: "PROBED",
    }),
    { protocolStatus: "UNVERIFIED", capabilitiesVerified: false },
  );
});

test("only a timestamped probe verifies protocol and probed capabilities", () => {
  assert.deepEqual(
    truthfulDeviceVerification(
      {
        protocolStatus: "VERIFIED",
        protocolVerifiedAt: "2026-10-16T04:58:00Z",
        capabilitySource: "PROBED",
      },
      Date.parse("2026-10-16T05:00:00Z"),
    ),
    { protocolStatus: "VERIFIED", capabilitiesVerified: true },
  );
});

test("invalid or materially future probe timestamps cannot verify a device", () => {
  const nowMs = Date.parse("2026-10-27T11:00:00Z");
  for (const protocolVerifiedAt of ["not-a-timestamp", "2026-10-27T11:06:00Z"]) {
    assert.deepEqual(
      truthfulDeviceVerification(
        {
          protocolStatus: "VERIFIED",
          protocolVerifiedAt,
          capabilitySource: "PROBED",
        },
        nowMs,
      ),
      { protocolStatus: "UNVERIFIED", capabilitiesVerified: false },
    );
  }
});

test("expired probe timestamps cannot remain verified indefinitely", () => {
  const nowMs = Date.parse("2026-10-29T12:00:00Z");
  assert.deepEqual(
    truthfulDeviceVerification(
      {
        protocolStatus: "VERIFIED",
        protocolVerifiedAt: "2026-10-28T11:59:59.999Z",
        capabilitySource: "PROBED",
      },
      nowMs,
    ),
    { protocolStatus: "UNVERIFIED", capabilitiesVerified: false },
  );
  assert.deepEqual(
    truthfulDeviceVerification(
      {
        protocolStatus: "VERIFIED",
        protocolVerifiedAt: "2026-10-28T12:00:00Z",
        capabilitySource: "PROBED",
      },
      nowMs,
    ),
    { protocolStatus: "VERIFIED", capabilitiesVerified: true },
  );
});

test("bounded clock skew still permits an otherwise valid probe", () => {
  assert.deepEqual(
    truthfulDeviceVerification(
      {
        protocolStatus: "VERIFIED",
        protocolVerifiedAt: "2026-10-27T11:04:59Z",
        capabilitySource: "PROBED",
      },
      Date.parse("2026-10-27T11:00:00Z"),
    ),
    { protocolStatus: "VERIFIED", capabilitiesVerified: true },
  );
});
