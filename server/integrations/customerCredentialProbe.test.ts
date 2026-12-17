import { describe, expect, it, vi } from "vitest";
import {
  credentialSchema,
  setupSchema,
  templateSchema,
} from "../../shared/connection-setup";
import { probeCustomerCredential } from "./customerCredentialProbe";
const secret = "123456:synthetic_bot_token";
const response = (body: unknown, status = 200) =>
  vi.fn(
    async () => new Response(JSON.stringify(body), { status })
  ) as unknown as typeof fetch;
describe("customer provider authentication probes", () => {
  it("verifies Telegram bot identity without sending messages", async () => {
    const request = response({
      ok: true,
      result: { id: 123, is_bot: true, username: "not returned" },
    });
    expect(
      await probeCustomerCredential(
        { integrationId: "telegram", accessToken: secret },
        request
      )
    ).toEqual({
      verified: true,
      code: "AUTH_VERIFIED_SYNC_UNTESTED",
      providerIdentity: "123",
    });
    expect(request).toHaveBeenCalledWith(
      "https://api.telegram.org/bot" + secret + "/getMe",
      expect.objectContaining({ method: "GET", redirect: "error" })
    );
  });
  it("rejects successful HTTP responses without provider identity", async () => {
    for (const body of [
      {},
      { ok: false },
      null,
      { ok: true, result: { id: 123, is_bot: false } },
      { ok: true, result: { id: 0, is_bot: true } },
      { ok: true, result: { id: -1, is_bot: true } },
      { ok: true, result: { id: 1.5, is_bot: true } },
      { ok: true, result: { id: Number.MAX_SAFE_INTEGER + 1, is_bot: true } },
    ])
      expect(
        (
          await probeCustomerCredential(
            { integrationId: "telegram", accessToken: secret },
            response(body)
          )
        ).verified
      ).toBe(false);
  });
  it("checks Salla identity and keeps its token out of the URL", async () => {
    const request = response({ data: { id: 123 } });
    expect(
      (
        await probeCustomerCredential(
          { integrationId: "salla", accessToken: secret },
          request
        )
      ).verified
    ).toBe(true);
    expect(request).toHaveBeenCalledWith(
      "https://accounts.salla.sa/oauth2/user/info",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer " + secret }),
      })
    );
  });
  it("uses separate Zid application and manager authorizations", async () => {
    const request = response({ status: "object", user: { id: "manager-1" } });
    expect(
      (
        await probeCustomerCredential(
          {
            integrationId: "zid",
            accessToken: secret,
            authorizationToken: "application_token",
          },
          request
        )
      ).verified
    ).toBe(true);
    expect(request).toHaveBeenCalledWith(
      "https://api.zid.sa/v1/managers/account/profile",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer application_token",
          "X-Manager-Token": secret,
        }),
      })
    );
  });
  it("requires WhatsApp phone identity to match the configured asset", async () => {
    const input = {
      integrationId: "whatsapp" as const,
      accessToken: secret,
      phoneNumberId: "123456789",
      graphVersion: "v25.0",
    };
    expect(
      (await probeCustomerCredential(input, response({ id: "123456789" })))
        .verified
    ).toBe(true);
    expect(
      (await probeCustomerCredential(input, response({ id: "987654321" })))
        .verified
    ).toBe(false);
  });
  it("sanitizes authorization failure, provider outage and exception details", async () => {
    expect(
      await probeCustomerCredential(
        { integrationId: "telegram", accessToken: secret },
        response({ error: secret }, 401)
      )
    ).toEqual({ verified: false, code: "AUTH_FAILED" });
    const request = vi.fn(async () => {
      throw new Error(secret);
    }) as unknown as typeof fetch;
    expect(
      await probeCustomerCredential(
        { integrationId: "telegram", accessToken: secret },
        request
      )
    ).toEqual({ verified: false, code: "PROVIDER_UNREACHABLE" });
  });
  it("rejects URL injection, unknown fields and incomplete provider setup", () => {
    expect(
      credentialSchema.safeParse({
        integrationId: "telegram",
        accessToken: secret + "/../sendMessage",
      }).success
    ).toBe(false);
    expect(
      credentialSchema.safeParse({ integrationId: "zid", accessToken: secret })
        .success
    ).toBe(false);
    expect(
      credentialSchema.safeParse({
        integrationId: "whatsapp",
        accessToken: secret,
        phoneNumberId: "../",
        graphVersion: "https://evil",
      }).success
    ).toBe(false);
    expect(
      setupSchema.safeParse({
        integrationId: "salla",
        sourceAlias: "متجري",
        tenantId: "other",
      }).success
    ).toBe(false);
    expect(
      templateSchema.safeParse({
        name: "قالب المؤسسة",
        steps: ["sites", "sites"],
      }).success
    ).toBe(false);
  });
});
