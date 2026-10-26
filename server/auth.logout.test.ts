import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import { ACCESS_COOKIE_NAME, COOKIE_NAME, REFRESH_COOKIE_NAME } from "../shared/const";
import type { TrpcContext } from "./_core/context";

type CookieCall = {
  name: string;
  options: Record<string, unknown>;
};

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(): { ctx: TrpcContext; clearedCookies: CookieCall[] } {
  const clearedCookies: CookieCall[] = [];

  const user: AuthenticatedUser = {
    id: 1,
    openId: "sample-user",
    email: "sample@example.com",
    name: "Sample User",
    loginMethod: "manus",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  const ctx: TrpcContext = {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: (name: string, options: Record<string, unknown>) => {
        clearedCookies.push({ name, options });
      },
    } as TrpcContext["res"],
  };

  return { ctx, clearedCookies };
}

describe("auth.logout", () => {
  it("clears access, refresh and legacy cookies with a truthful receipt", async () => {
    const { ctx, clearedCookies } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.auth.logout();

    expect(result).toEqual({
      success: true,
      localLogout: true,
      serverRefreshRevocation: "NO_REFRESH_TOKEN",
      retryRequired: false,
    });
    expect(clearedCookies).toHaveLength(3);
    expect(clearedCookies.map(call => [call.name, call.options.path])).toEqual([
      [ACCESS_COOKIE_NAME, "/"],
      [REFRESH_COOKIE_NAME, "/api/auth"],
      [COOKIE_NAME, "/"],
    ]);
    for (const call of clearedCookies) {
      expect(call.options).toMatchObject({
        secure: true,
        sameSite: "none",
        httpOnly: true,
      });
    }
  });
});
