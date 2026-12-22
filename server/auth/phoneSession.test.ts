import { afterEach, describe, expect, it, vi } from "vitest";
import { sdk } from "../_core/sdk";

vi.mock("../db", () => ({}));
vi.mock("../_core/env", () => ({ ENV: {
  cookieSecret: "synthetic-test-key-not-valid-in-production",
  appId: "unit",
} }));

afterEach(() => vi.useRealTimers());

describe("Phone enrolment", () => {
  it("requires primary authentication and expires the binding window, not the session", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const primary = await sdk.createSessionToken("unit", { primaryLogin: true });
    const ordinary = await sdk.createSessionToken("unit");
    expect(await sdk.verifySession(ordinary, true)).toBeNull();
    expect((await sdk.verifySession(primary, true))?.openId).toBe("unit");
    vi.setSystemTime(new Date("2026-01-01T00:10:01Z"));
    expect(await sdk.verifySession(primary, true)).toBeNull();
    expect((await sdk.verifySession(primary))?.openId).toBe("unit");
    expect((await sdk.verifySession(ordinary))?.openId).toBe("unit");
  });
});
