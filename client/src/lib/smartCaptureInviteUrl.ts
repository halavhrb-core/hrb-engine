export type SmartCaptureInviteUrl = {
  token: string | null;
  cleanPath: string;
};

/**
 * Extract a Smart Capture invite without leaving the bearer secret in the
 * browser address. New links use the URL fragment so the secret is not sent
 * in the HTTP request; legacy query links remain redeemable and are scrubbed.
 */
export function extractAndScrubSmartCaptureInviteUrl(
  href: string,
): SmartCaptureInviteUrl {
  const url = new URL(href);
  const hashLooksLikeParams =
    url.hash.startsWith("#invite=") || url.hash.includes("&invite=");
  const fragmentParams = hashLooksLikeParams
    ? new URLSearchParams(url.hash.slice(1))
    : null;
  const token = fragmentParams?.get("invite") ?? url.searchParams.get("invite");

  url.searchParams.delete("invite");
  if (fragmentParams) {
    fragmentParams.delete("invite");
    const cleanFragment = fragmentParams.toString();
    url.hash = cleanFragment ? `#${cleanFragment}` : "";
  }

  return {
    token,
    cleanPath: `${url.pathname}${url.search}${url.hash}`,
  };
}
