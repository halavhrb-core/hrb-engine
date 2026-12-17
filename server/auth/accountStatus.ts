/** Only an explicitly active stored account may authenticate a request. */
export function isActiveAccountStatus(status: unknown): status is "active" {
  return status === "active";
}
