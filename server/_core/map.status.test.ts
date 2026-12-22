import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRequest } from "./map";

describe("Google Maps Web Service status handling", () => {
  beforeEach(() => {
    vi.stubEnv("HRB_GOOGLE_MAPS_SERVER_ENABLED", "true");
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-server-key");
    vi.stubEnv("VITE_GOOGLE_MAPS_BROWSER_KEY", "test-browser-key");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("makes no requests while the server gate is closed or credentials overlap", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    vi.stubEnv("HRB_GOOGLE_MAPS_SERVER_ENABLED", "false");
    await expect(makeRequest("/maps/api/geocode/json")).rejects.toThrow("MAPS_SERVER_DISABLED");
    vi.stubEnv("HRB_GOOGLE_MAPS_SERVER_ENABLED", "true");
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-browser-key");
    await expect(makeRequest("/maps/api/geocode/json")).rejects.toThrow("MAPS_SERVER_KEY_MUST_BE_SEPARATE");
    expect(request).not.toHaveBeenCalled();
  });

  it("sends a single server credential to Google and refuses any other origin", async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "OK" }) });
    vi.stubGlobal("fetch", request);
    await expect(makeRequest("//example.invalid/maps")).rejects.toThrow("MAPS_INVALID_ENDPOINT");
    await makeRequest("/maps/api/geocode/json?key=other", { key: "ignored", address: "Riyadh" });
    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0];
    expect(new URL(url).origin).toBe("https://maps.googleapis.com");
    expect(new URL(url).searchParams.getAll("key")).toEqual(["test-server-key"]);
    expect(options.redirect).toBe("error");
  });

  it("fails closed when Google returns REQUEST_DENIED with HTTP 200", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({
        status: "REQUEST_DENIED",
        error_message: "Sensitive diagnostic test-server-key",
      }),
    }));

    await expect(makeRequest("/maps/api/geocode/json", { address: "Riyadh" }))
      .rejects.toThrow(/^Google Maps API returned REQUEST_DENIED$/);
  });

  it("accepts a normal OK response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({ status: "OK", results: [{ place_id: "x" }] }),
    }));

    await expect(makeRequest("/maps/api/geocode/json", { address: "Riyadh" }))
      .resolves.toMatchObject({ status: "OK" });
  });

  it("accepts ZERO_RESULTS as a valid empty result", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({ status: "ZERO_RESULTS", results: [] }),
    }));

    await expect(makeRequest("/maps/api/geocode/json", { address: "No such place" }))
      .resolves.toMatchObject({ status: "ZERO_RESULTS", results: [] });
  });
});
