import { loginEntryPath, waitForLoginOptions } from "./loginFlow";
import { describe, expect, it } from "vitest";
import { INDIVIDUAL_TERMS_VERSION } from "@shared/individualAccount";
import {
  individualProfile,
  individualSignupStartSchema,
  individualSignupVerifySchema,
  signupStartSchema,
} from "./authEntry";

describe("individual signup", () => {
  const person = { ownerName: "هند", email: "person@example.org" };

  it.each(["engineer", "supervisor", "advertiser", "consultant", "other"])(
    "sends %s as a profile label without a role or business",
    profession => {
      expect(individualProfile(profession)).toStrictEqual({
        accountType: "individual",
        profession,
        termsVersion: INDIVIDUAL_TERMS_VERSION,
      });
    },
  );

  it.each(["", "admin", "__proto__", "constructor", "toString"])(
    "rejects missing or unsupported profession %s",
    value => expect(individualProfile(value)).toBeNull(),
  );

  it("uses personal name and email, never the hidden business or role fields", () => {
    const data = { ...person, businessName: "old", role: "admin", code: "021453" };
    expect(individualSignupStartSchema.parse(data)).toStrictEqual(person);
    expect(individualSignupVerifySchema.parse(data)).toStrictEqual({ ...person, code: data.code });
    expect(individualSignupStartSchema.safeParse({ ...person, ownerName: " " }).success).toBe(false);
    expect(individualSignupStartSchema.safeParse({ ...person, email: "bad" }).success).toBe(false);
    expect(individualSignupVerifySchema.safeParse(person).success).toBe(false);
    expect(individualSignupVerifySchema.safeParse({ ...person, code: "012" }).success).toBe(false);
  });

  it("retains the business name requirement for business signup", () => {
    expect(signupStartSchema.safeParse(person).success).toBe(false);
    expect(signupStartSchema.safeParse({ ...person, businessName: "مثال" }).success).toBe(true);
  });
});

describe("mobile entry", () => {
  const origin = "https://hrb.it.com";
  const checking = {
    checking: true, password: false, phone: false, email: false, google: false, microsoft: false,
  };

  it("keeps one-tap choices and excludes consent and stale errors from new links", () => {
    const search = "?error=failed&termsAccepted=true&profession=engineer&role=admin";
    expect(loginEntryPath("signup", "individual", search, origin)).toBe("/login?mode=signup&accountType=individual");
    expect(loginEntryPath("signup", "business", search, origin)).toBe("/login?mode=signup");
    expect(loginEntryPath("login", "individual", search, origin)).toBe("/login");
  });

  it.each(["/advisor", "/dashboard", "/retail?view=products#stock"])(
    "retains a guarded destination %s across sign-up and sign-in",
    next => {
      const target = loginEntryPath("signup", "individual", "?next=" + encodeURIComponent(next), origin);
      const back = loginEntryPath("login", "business", new URL(target, origin).search, origin);
      expect(back).toBe("/login?next=" + encodeURIComponent(next));
    },
  );

  it.each(["//external.example", "https://external.example", "/login", "/api/auth/me"])(
    "drops invalid or looping targets %s",
    next => expect(loginEntryPath("login", "business", "?next=" + encodeURIComponent(next), origin)).toBe("/login"),
  );

  it.each(["google", "microsoft", "email"] as const)("shows %s without waiting for slower methods", key => {
    const options = { ...checking, [key]: true };
    expect(waitForLoginOptions("login", options)).toBe(false);
    expect(waitForLoginOptions("signup", options)).toBe(false);
    expect(waitForLoginOptions("forgot", options)).toBe(key !== "email");
  });

  it("keeps password and linked phone sign-in separate from registration", () => {
    for (const provider of [{ phone: true }, { password: true }]) {
      expect(waitForLoginOptions("login", { ...checking, ...provider })).toBe(false);
      expect(waitForLoginOptions("signup", { ...checking, ...provider })).toBe(true);
    }
    expect(waitForLoginOptions("login", checking)).toBe(true);
    expect(waitForLoginOptions("login", { ...checking, checking: false })).toBe(false);
  });
});
