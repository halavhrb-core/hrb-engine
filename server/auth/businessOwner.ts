import type { Request } from "express";
import { sdk } from "../_core/sdk";
import { isPlatformOwnerIdentity } from "./platformOwner";

export async function businessOwner(req: Request) {
  if (process.env.HRB_APP_SCOPE !== "business") return null;
  const principal = await sdk.authenticateRequest(req).catch(() => null);
  if (!principal || principal.isCron || principal.status !== "active" ||
      principal.tenantId !== "platform" || !isPlatformOwnerIdentity(principal)) return null;
  return principal;
}
