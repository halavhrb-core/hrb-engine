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

export function normalizeCapabilities(values: readonly DeviceCapability[]) {
  return [...new Set(values)].sort() as DeviceCapability[];
}

export function truthfulDeviceVerification(input: {
  protocolStatus: ProtocolStatus;
  protocolVerifiedAt: string | null;
  capabilitySource: "DECLARED" | "PROBED";
}) {
  const protocolVerified =
    input.protocolStatus === "VERIFIED" && Boolean(input.protocolVerifiedAt);
  return {
    protocolStatus: protocolVerified ? ("VERIFIED" as const) : input.protocolStatus === "FAILED" ? ("FAILED" as const) : ("UNVERIFIED" as const),
    capabilitiesVerified:
      protocolVerified && input.capabilitySource === "PROBED",
  };
}
