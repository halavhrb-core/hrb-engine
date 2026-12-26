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
