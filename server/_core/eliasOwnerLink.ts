// The deployment operator supplies one specific editor URL. No URL is read from the request.
// This is an owner-only link. It grants no access and is never a chat or webhook destination.
export function eliasOwnerLink(configured: string | undefined): { eliasUrl?: string } {
  const value = configured?.trim();
  if (!value || value.length > 280) return {};
  if (!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.app\.n8n\.cloud\/projects\/[A-Za-z0-9_-]{1,64}\/agents\/[A-Za-z0-9_-]{1,64}$/.test(value)) return {};
  return { eliasUrl: value };
}
