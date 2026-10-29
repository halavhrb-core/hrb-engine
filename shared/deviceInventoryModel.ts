export const DEVICE_CAPABILITIES = [
  "LIVE_VIDEO",
  "RECORDING",
  "MOTION",
  "TEMPERATURE",
  "HUMIDITY",
  "WEIGHT",
  "ACCESS_EVENT",
  "BARCODE_SCAN",
] as const;

export type DeviceCapability = (typeof DEVICE_CAPABILITIES)[number];
export type ProtocolStatus = "UNVERIFIED" | "VERIFIED" | "FAILED";
export const DEVICE_VERIFICATION_MAX_AGE_MS = 24 * 60 * 60_000;

export function normalizeCapabilities(values: readonly DeviceCapability[]) {
  return [...new Set(values)].sort() as DeviceCapability[];
}

export function truthfulDeviceVerification(
  input: {
    protocolStatus: ProtocolStatus;
    protocolVerifiedAt: string | null;
    capabilitySource: "DECLARED" | "PROBED";
  },
  nowMs = Date.now(),
) {
  const verifiedAtMs = Date.parse(input.protocolVerifiedAt ?? "");
  const protocolVerified =
    input.protocolStatus === "VERIFIED" &&
    Number.isFinite(verifiedAtMs) &&
    verifiedAtMs >= nowMs - DEVICE_VERIFICATION_MAX_AGE_MS &&
    verifiedAtMs <= nowMs + 5 * 60_000;
  return {
    protocolStatus: protocolVerified ? ("VERIFIED" as const) : input.protocolStatus === "FAILED" ? ("FAILED" as const) : ("UNVERIFIED" as const),
    capabilitiesVerified:
      protocolVerified && input.capabilitySource === "PROBED",
  };
}
