// Identifiers are opaque references, never URLs or bearer credentials.
export const advisorTypes = [
  "image/jpeg", "image/png", "image/webp", "application/pdf",
  "video/mp4", "video/quicktime", "video/webm",
] as const;
export type AdvisorType = typeof advisorTypes[number];
export const maxAdvisorBytes = 16 * 1024 * 1024;
export const advisorRef = /^[a-f0-9]{32}_[a-f0-9]{8}$/;
export type MediaMeta = { contentType: AdvisorType; contentLength: number; checksum: string };
