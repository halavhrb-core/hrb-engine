import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidGoogleMapsBrowserKey } from "../client/src/components/Map";

describe("Google Maps browser configuration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("accepts only the expected Google browser API-key shape", () => {
    expect(isValidGoogleMapsBrowserKey(`AIza${"A".repeat(35)}`)).toBe(true);
    expect(isValidGoogleMapsBrowserKey("copied-label-and-value")).toBe(false);
    expect(isValidGoogleMapsBrowserKey("")).toBe(false);
    expect(isValidGoogleMapsBrowserKey(undefined)).toBe(false);
  });

  it("rejects missing or malformed configuration before loading any script", async () => {
    for (const [key, failure] of [["", "MAPS_NOT_CONFIGURED"], ["bad-key", "MAPS_INVALID_CONFIGURATION"]]) {
      vi.stubEnv("VITE_GOOGLE_MAPS_BROWSER_KEY", key);
      vi.resetModules();
      const { loadGoogleMaps } = await import("../client/src/components/Map");
      await expect(loadGoogleMaps()).rejects.toThrow(failure);
    }
  });

  it("retries a failed script once and honors a late Google rejection", async () => {
    vi.stubEnv("VITE_GOOGLE_MAPS_BROWSER_KEY", `AIza${"A".repeat(35)}`);
    const browser = { setTimeout, gm_authFailure: vi.fn(), google: undefined } as {
      setTimeout: typeof setTimeout;
      gm_authFailure: () => void;
      google?: { maps: { Map: typeof Map } };
    };
    const previousCallback = browser.gm_authFailure;
    vi.stubGlobal("window", browser);
    let current: HTMLScriptElement | undefined;
    const appendChild = vi.fn((script: HTMLScriptElement) => { current = script; });
    vi.stubGlobal("document", {
      head: { appendChild },
      getElementById: () => current,
      createElement: () => ({ remove() { current = undefined; } }),
    });
    const { loadGoogleMaps } = await import("../client/src/components/Map");
    const first = loadGoogleMaps();
    expect(loadGoogleMaps()).toBe(first);
    current!.onerror!(new Event("error"));
    await expect(first).rejects.toThrow("MAPS_LOAD_FAILED");
    expect(current).toBeUndefined();
    const retry = loadGoogleMaps();
    expect(appendChild).toHaveBeenCalledTimes(2);
    browser.google = { maps: { Map } };
    current!.onload!(new Event("load"));
    await retry;
    browser.gm_authFailure();
    expect(previousCallback).toHaveBeenCalledTimes(1);
    await expect(loadGoogleMaps()).rejects.toThrow("MAPS_REJECTED");
  });
});
