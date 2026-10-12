export type SiteQrResult =
  | { kind: "HRB_INVITATION"; path: string }
  | { kind: "HIK_CONNECT" | "UNSUPPORTED" | "INVALID" };

/** A decoded QR is untrusted input, never an instruction or an automatic request. */
export function classifySiteQr(raw: string): SiteQrResult {
  if (!raw || raw.length > 4096 || /[\u0000-\u001f\u007f\\]/.test(raw))
    return { kind: "INVALID" };
  const value = raw.trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: "UNSUPPORTED" };
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return { kind: "INVALID" };
  if (url.hostname === "hrb.it.com") {
    if (url.pathname !== "/monitoring/connect") return { kind: "INVALID" };
    const query = [...url.searchParams.entries()];
    const fragment = [...new URLSearchParams(url.hash.slice(1)).entries()];
    if (
      query.length !== 1 ||
      query[0][0] !== "id" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        query[0][1]
      )
    )
      return { kind: "INVALID" };
    if (
      fragment.length !== 1 ||
      fragment[0][0] !== "invite" ||
      !/^[a-f0-9]{64}$/.test(fragment[0][1])
    )
      return { kind: "INVALID" };
    return {
      kind: "HRB_INVITATION",
      path:
        "/monitoring/connect?id=" + query[0][1] + "#invite=" + fragment[0][1],
    };
  }
  // This is domain recognition only, NOT validated vendor authorization.
  if (
    url.hostname === "hik-connect.com" ||
    url.hostname.endsWith(".hik-connect.com")
  )
    return { kind: "HIK_CONNECT" };
  return { kind: "UNSUPPORTED" };
}
