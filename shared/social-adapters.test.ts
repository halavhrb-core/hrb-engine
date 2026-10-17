import { describe, expect, it } from "vitest";
import {
  SOCIAL_ADAPTER_IDS,
  SOCIAL_ADAPTERS,
  projectSocialAdapterState,
} from "./social-adapters";

describe("independent social adapter truth contract", () => {
  it("defines exactly the four requested independent adapters", () => {
    expect(SOCIAL_ADAPTER_IDS).toEqual([
      "instagram",
      "tiktok",
      "snapchat",
      "telegram",
    ]);
  });

  it("keeps every provider draft-only and unable to publish", () => {
    for (const id of SOCIAL_ADAPTER_IDS) {
      expect(SOCIAL_ADAPTERS[id].publishingMode).toBe("DRAFT_ONLY");
      expect(projectSocialAdapterState({ id, persistedStatus: "ACTIVE" }).canPublish).toBe(false);
    }
  });

  it("does not turn a provider-portal visit into a connected account", () => {
    for (const id of ["instagram", "tiktok", "snapchat"] as const) {
      const result = projectSocialAdapterState({
        id,
        persistedStatus: "AUTH_VERIFIED",
        lastCheckResult: "AUTH_OK_NO_SYNC",
      });
      expect(result.canClaimConnected).toBe(false);
      expect(result.callbackImplemented).toBe(false);
      expect(result.identityReadImplemented).toBe(false);
    }
  });

  it("accepts Telegram identity only after the existing read-only getMe probe", () => {
    expect(
      projectSocialAdapterState({
        id: "telegram",
        persistedStatus: "AUTH_VERIFIED",
        lastCheckResult: "AUTH_OK_NO_SYNC",
      }),
    ).toMatchObject({
      state: "IDENTITY_VERIFIED_SYNC_UNTESTED",
      canClaimConnected: true,
      canRefresh: true,
      canPublish: false,
    });
  });

  it("does not claim Telegram identity from status alone", () => {
    expect(
      projectSocialAdapterState({
        id: "telegram",
        persistedStatus: "AUTH_VERIFIED",
        lastCheckResult: "AUTH_FAILED",
      }).canClaimConnected,
    ).toBe(false);
  });

  it("treats disconnect as local until provider revocation is proven", () => {
    const result = projectSocialAdapterState({
      id: "instagram",
      persistedStatus: "DISABLED",
    });
    expect(result.state).toBe("DISCONNECTED_LOCAL");
    expect(result.providerRevocationVerified).toBe(false);
  });
});
