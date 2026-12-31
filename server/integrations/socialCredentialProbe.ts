import type { ConnectionCredentials } from "../../shared/connection-setup";

// Identity/read-only proof, not publication, ad management or synchronization.
// Never send credentials to user supplied URLs. Match an explicitly chosen account.
export function socialProbeTarget(input: ConnectionCredentials): string | null {
  if (!input.providerAccountId) return null;
  switch (input.integrationId) {
    case "facebook":
      return /^v\d{1,3}\.\d{1,2}$/.test(input.graphVersion ?? "")
        ? "https://graph.facebook.com/" + input.graphVersion + "/me?fields=id" : null;
    case "instagram":
      return /^v\d{1,3}\.\d{1,2}$/.test(input.graphVersion ?? "")
        ? "https://graph.facebook.com/" + input.graphVersion + "/me?fields=instagram_business_account%7Bid%7D" : null;
    case "tiktok": return "https://open.tiktokapis.com/v2/user/info/?fields=open_id";
    case "snapchat": return "https://adsapi.snapchat.com/v1/me/organizations";
    case "linkedin": return "https://api.linkedin.com/v2/userinfo";
    case "youtube": return "https://youtube.googleapis.com/youtube/v3/channels?part=id&mine=true";
    case "x": return "https://api.x.com/2/users/me";
    default: return null;
  }
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
export function socialProofMatches(input: ConnectionCredentials, response: unknown): boolean {
  const id = input.providerAccountId;
  if (!id || !socialProbeTarget(input)) return false;
  const body = object(response);
  if (input.integrationId !== "tiktok" && (body.error || body.errors)) return false;
  switch (input.integrationId) {
    case "facebook": return body.id === id;
    case "instagram": return object(body.instagram_business_account).id === id;
    case "tiktok": return object(body.error).code === "ok" && object(object(body.data).user).open_id === id;
    case "snapchat": return body.request_status === "success" && Array.isArray(body.organizations) &&
      body.organizations.some(value => object(value).sub_request_status === "success" && object(object(value).organization).id === id);
    case "linkedin": return body.sub === id;
    case "youtube": return Array.isArray(body.items) && body.items.some(value => object(value).id === id);
    case "x": return object(body.data).id === id;
    default: return false;
  }
}
