import { describe, expect, it } from "vitest";
import {
  SOCIAL_ADAPTER_IDS,
  SOCIAL_ADAPTERS,
  canCommitSocialCredential,
  decideSocialConnectionStart,
  finalizeCredentialVerification,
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

  it("does not report a new handoff when verified durable state is preserved", () => {
    expect(decideSocialConnectionStart("AUTH_VERIFIED")).toEqual({
      started: false,
      state: "AUTH_VERIFIED",
      alreadyEstablished: true,
    });
    expect(decideSocialConnectionStart("ACTIVE").started).toBe(false);
    expect(decideSocialConnectionStart("DEGRADED")).toEqual({
      started: false,
      state: "DEGRADED",
      alreadyEstablished: false,
    });
  });

  it("starts or resumes only an explicitly restartable durable state", () => {
    for (const status of [undefined, "NOT_CONFIGURED", "DISABLED", "disabled", "AWAITING_AUTHORIZATION"]) {
      expect(decideSocialConnectionStart(status)).toMatchObject({
        started: true,
        state: "AWAITING_AUTHORIZATION",
      });
    }
  });

  it("commits a social credential only for the currently armed handoff", () => {
    expect(canCommitSocialCredential("AWAITING_AUTHORIZATION")).toBe(true);
    expect(canCommitSocialCredential(" awaiting_authorization ")).toBe(true);
    for (const status of [undefined, "DISABLED", "AUTH_VERIFIED", "ACTIVE", "DEGRADED"])
      expect(canCommitSocialCredential(status)).toBe(false);
  });

  it("does not report provider success after the credential changed", () => {
    const proof = { verified: true, code: "AUTH_VERIFIED_SYNC_UNTESTED" };
    expect(finalizeCredentialVerification(proof, true)).toEqual({
      ...proof,
      syncVerified: false,
    });
    expect(finalizeCredentialVerification(proof, false)).toEqual({
      verified: false,
      code: "STALE_AUTHORIZATION",
      syncVerified: false,
    });
  });
});

