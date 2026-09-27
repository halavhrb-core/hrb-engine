import { afterEach, describe, expect, it, vi } from "vitest";

describe("legacy OAuth configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("does not report a startup error when the legacy OAuth server is intentionally absent", async () => {
    vi.stubEnv("OAUTH_SERVER_URL", "");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await import("./sdk");

    expect(error).not.toHaveBeenCalledWith(
      expect.stringContaining("OAUTH_SERVER_URL")
    );
  });

  it("fails closed only when a legacy OAuth network operation is requested", async () => {
    vi.stubEnv("OAUTH_SERVER_URL", "");
    const { sdk } = await import("./sdk");

    await expect(
      sdk.exchangeCodeForToken("unused-code", "unused-state")
    ).rejects.toThrow("LEGACY_OAUTH_NOT_CONFIGURED");
  });
});
