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
    truthfulDeviceVerification({
      protocolStatus: "VERIFIED",
      protocolVerifiedAt: "2026-10-16T04:58:00Z",
      capabilitySource: "PROBED",
    }),
    { protocolStatus: "VERIFIED", capabilitiesVerified: true },
  );
});
