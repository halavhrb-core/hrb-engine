export type OAuthLinkCandidate = {
  status: string;
  oauthProvider: string | null;
  oauthProviderId: string | null;
};

/**
 * Email is only a discovery hint after the provider has verified it. It must
 * never authorize replacing an existing provider binding.
 */
export function isEligibleForVerifiedOAuthLink(
  account: OAuthLinkCandidate,
): boolean {
  return (
    account.status === "active" &&
    account.oauthProvider === null &&
    account.oauthProviderId === null
  );
}
