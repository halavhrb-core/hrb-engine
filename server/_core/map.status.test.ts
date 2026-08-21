import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRequest } from "./map";

describe("Google Maps Web Service status handling", () => {
  const originalKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;

  beforeEach(() => {
    process.env.GOOGLE_MAPS_SERVER_API_KEY = "test-server-key";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalKey === undefined) delete process.env.GOOGLE_MAPS_SERVER_API_KEY;
    else process.env.GOOGLE_MAPS_SERVER_API_KEY = originalKey;
  });

  it("fails closed when Google returns REQUEST_DENIED with HTTP 200", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({
        status: "REQUEST_DENIED",
        error_message: "This API key is not authorized to use this service or API.",
      }),
    }));

    await expect(makeRequest("/maps/api/geocode/json", { address: "Riyadh" }))
      .rejects.toThrow(/REQUEST_DENIED/);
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
