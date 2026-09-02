import { describe, expect, it } from "vitest";
import { isAllowedPlatformOwnerMicrosoftEmail } from "./microsoftOAuth";

describe("Microsoft platform-owner email policy", () => {
  it("allows only the configured HRB owner email when an allow-list is present", () => {
    const configuredOwners = ["ferad@halavhrb.com"];

    expect(
      isAllowedPlatformOwnerMicrosoftEmail(
        "FERAD@HALAVHRB.COM",
        configuredOwners,
      ),
    ).toBe(true);
    expect(
      isAllowedPlatformOwnerMicrosoftEmail(
        "client@halavhrb.com",
        configuredOwners,
      ),
    ).toBe(false);
  });

  it("does not create an email restriction when no owner email is configured", () => {
    expect(
      isAllowedPlatformOwnerMicrosoftEmail("owner@example.com", []),
    ).toBe(true);
  });
});