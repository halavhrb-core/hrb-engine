import { describe, expect, it } from "vitest";
import { selectMicrosoftIdentity } from "./microsoftOAuth";

const key = "a".repeat(43);
const otherKey = "b".repeat(43);
const ownerEmail = "owner@unit.invalid";
const ownerIds = "41";
const subscriber = {
  id: 83, openid: "unit-subscriber", role: "admin", tenant_id: "org-a",
  status: "active", oauth_provider: "microsoft", oauth_provider_id: key,
};
const owner = { ...subscriber, id: 41, openid: "unit-owner", tenant_id: "platform" };

describe("Microsoft identity binding", () => {
  it("recognises a linked subscriber even after an email change", () => {
    expect(selectMicrosoftIdentity(
      [subscriber], key, "renamed@unit.invalid", ownerIds, [ownerEmail],
    )).toEqual(subscriber);
  });

  it("requires a unique link across institutions, even when one row is the owner", () => {
    const other = { ...subscriber, id: 84, openid: "unit-other", tenant_id: "org-b" };
    for (const rows of [[], [subscriber, other], [owner, subscriber]]) {
      expect(selectMicrosoftIdentity(rows, key, ownerEmail, ownerIds, [ownerEmail])).toBeNull();
    }
  });

  it.each(["suspended", "disabled", "pending"])("rejects a %s account", status => {
    expect(selectMicrosoftIdentity(
      [{ ...subscriber, status }], key, "member@unit.invalid", ownerIds, [ownerEmail],
    )).toBeNull();
  });

  it("never treats a matching address as proof of an unlinked or different identity", () => {
    for (const account of [subscriber, owner]) {
      for (const link of [
        { oauth_provider: null, oauth_provider_id: null },
        { oauth_provider: "google", oauth_provider_id: key },
        { oauth_provider: "microsoft", oauth_provider_id: otherKey },
        { oauth_provider: "microsoft", oauth_provider_id: null },
      ]) {
        expect(selectMicrosoftIdentity(
          [{ ...account, ...link }], key, ownerEmail, ownerIds, [ownerEmail],
        )).toBeNull();
      }
    }
  });

  it("requires an explicit owner address in addition to the Microsoft link", () => {
    expect(selectMicrosoftIdentity([owner], key, ownerEmail, ownerIds, [])).toBeNull();
    expect(selectMicrosoftIdentity(
      [owner], key, "other@unit.invalid", ownerIds, [ownerEmail],
    )).toBeNull();
    expect(selectMicrosoftIdentity(
      [owner], key, ownerEmail, ownerIds, [ownerEmail],
    )).toEqual(owner);
  });
});
