// Only the deployment operator selects this agent. Preserve existing editor configuration,
// but return the native authenticated conversation without disclosing the workspace project.
// This URL is for owner navigation only. It grants no access and is never a webhook.
export function eliasOwnerLink(configured: string | undefined): { eliasUrl?: string } {
  const value = configured?.trim();
  if (!value || value.length > 280) return {};
  const match = /^(https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.app\.n8n\.cloud)\/(?:projects\/[A-Za-z0-9_-]{1,64}|assistant)\/agents\/([A-Za-z0-9_-]{1,64})$/.exec(value);
  if (!match) return {};
  const [, origin, agentId] = match;
  return { eliasUrl: origin + "/assistant/agents/" + agentId };
}
