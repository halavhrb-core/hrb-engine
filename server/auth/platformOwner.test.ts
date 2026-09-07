import { describe, expect, it } from "vitest";
import {
  isPlatformOwnerIdentity,
  parsePlatformOwnerUserIds,
  postLoginPathForIdentity,
} from "./platformOwner";

describe("platform owner identity", () => {
  it("fails closed when no owner identifiers are configured", () => {
    expect(isPlatformOwnerIdentity({ id: 1, role: "admin" }, undefined)).toBe(false);
  });

  it("requires both admin role and an explicitly configured user id", () => {
    expect(isPlatformOwnerIdentity({ id: 7, role: "admin" }, "7, 19")).toBe(true);
    expect(isPlatformOwnerIdentity({ id: 8, role: "admin" }, "7, 19")).toBe(false);
    expect(isPlatformOwnerIdentity({ id: 7, role: "operations_manager" }, "7, 19")).toBe(false);
  });

  it("ignores malformed, zero, negative and unsafe identifiers", () => {
    expect([...parsePlatformOwnerUserIds("1, 0, -2, text, 9007199254740992, 5")])
      .toEqual([1, 5]);
  });

  it("sends each identity to its dedicated one-tap entry surface", () => {
    expect(postLoginPathForIdentity({ id: 7, role: "admin" }, "7, 19"))
      .toBe("/admin/platform");
    expect(postLoginPathForIdentity({ id: 8, role: "admin" }, "7, 19"))
      .toBe("/admin");
    expect(postLoginPathForIdentity({ id: 9, role: "employee" }, "7, 19"))
      .toBe("/dashboard");
  });

  it("never treats an unlisted admin as the platform owner", () => {
    expect(postLoginPathForIdentity({ id: 8, role: "admin" }, "7"))
      .not.toBe("/admin/platform");
  });
});
