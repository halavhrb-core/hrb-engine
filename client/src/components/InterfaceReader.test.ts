import { describe, expect, it } from "vitest";
import { prepareSpeech, speechLanguage } from "./interfaceSpeech";

describe("Arabic interface reader", () => {
  it("reads mixed HRB labels in Arabic and English labels in English", () => {
    expect(speechLanguage("الدخول عبر حساب Google")).toBe("ar-SA");
    expect(speechLanguage("Sign in to HRB")).toBe("en-US");
  });

  it("keeps the first occurrence despite punctuation, spacing and vowel marks", () => {
    expect(prepareSpeech(["الْمَبيعات", " المبيعات! ", "حساب  جديد", "حساب جديد", ""])).toEqual([
      "الْمَبيعات", "حساب جديد",
    ]);
  });

  it("skips credentials, links, identifiers, mobile numbers and verification codes", () => {
    expect(prepareSpeech([
      "تسجيل الدخول", "user@example.test", "+966 50 123 4567", "٠٥٥-١٢٣-٤٥٦٧", "رمز ١٢٣٤",
      "https://example.test", "password: abc", "رمز التحقق: xy", "aBC123abcdefghij12345678",
    ])).toEqual(["تسجيل الدخول"]);
  });

  it("splits lengthy paragraphs without dropping words or repeating a paragraph", () => {
    const paragraph = "مراجعة بيانات المبيعات والفروع ".repeat(16).trim();
    const parts = prepareSpeech([paragraph, paragraph]);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every(part => part.length <= 160)).toBe(true);
    expect(parts.join(" ")).toBe(paragraph);
  });
});
