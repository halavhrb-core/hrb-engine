import { describe, expect, it } from "vitest";
import { isValidGoogleMapsBrowserKey } from "../client/src/components/Map";

describe("Google Maps browser configuration", () => {
  it("accepts only the expected Google browser API-key shape", () => {
    expect(isValidGoogleMapsBrowserKey(`AIza${"A".repeat(35)}`)).toBe(true);
    expect(isValidGoogleMapsBrowserKey("copied-label-and-value")).toBe(false);
    expect(isValidGoogleMapsBrowserKey("")).toBe(false);
    expect(isValidGoogleMapsBrowserKey(undefined)).toBe(false);
  });
});
