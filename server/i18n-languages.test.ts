import { afterEach, describe, expect, it, vi } from "vitest";
import i18n, { getLanguage, initI18n, isLanguage, languages, setLanguage, t } from "../client/src/lib/i18n";

afterEach(() => {
  setLanguage("ar");
  vi.unstubAllGlobals();
});

describe("HRB language catalog", () => {
  it("preserves the existing languages and adds Pashto and Korean", () => {
    expect(languages.map(language => language.code)).toEqual(
      ["ar", "en", "ur", "hi", "bn", "ne", "tl", "id", "ps", "ko"]
    );
    expect(languages.filter(language => language.dir === "rtl").map(language => language.code))
      .toEqual(["ar", "ur", "ps"]);
  });

  it("provides every common translation key for every language", () => {
    const keys = Object.keys(i18n.translations.ar).sort();
    for (const language of languages) {
      const dictionary = i18n.translations[language.code];
      expect(Object.keys(dictionary).sort()).toEqual(keys);
      expect(Object.values(dictionary).every(value => value.trim().length > 0)).toBe(true);
    }
  });

  it("restores a valid stored language and writing direction before rendering", () => {
    const root = { lang: "", dir: "" };
    const storage = new Map<string, string>([["hrb_lang", "ps"]]);
    vi.stubGlobal("document", { documentElement: root });
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    initI18n();
    expect(getLanguage()).toBe("ps");
    expect(root).toEqual({ lang: "ps", dir: "rtl" });
    expect(t("save")).toBe("خوندي کړئ");
    setLanguage("ko");
    expect(root).toEqual({ lang: "ko", dir: "ltr" });
    expect(storage.get("hrb_lang")).toBe("ko");
    expect(t("save")).toBe("저장");
  });

  it("rejects invalid saved locale values and works without browser storage", () => {
    expect(isLanguage("invalid")).toBe(false);
    vi.stubGlobal("localStorage", { getItem: () => "invalid", setItem: () => { throw new Error("blocked"); } });
    setLanguage("ar");
    initI18n();
    expect(getLanguage()).toBe("ar");
    expect(t("save")).toBe("حفظ");
  });
});
