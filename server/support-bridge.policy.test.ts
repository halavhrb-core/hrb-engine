import { describe, expect, it } from "vitest";
import {
  SUPPORT_ACTION_POLICY,
  actionAllowedBySession,
  uniqueCapabilities,
} from "../shared/support-bridge";
import {
  isPlatformSupportIdentity,
  parsePlatformSupportUserIds,
} from "./auth/platformSupport";

describe("HRB Support Bridge policy", () => {
  it("deduplicates only known capabilities", () => {
    expect(uniqueCapabilities([
      "screen:view",
      "screen:view",
      "device:diagnostics",
    ])).toEqual(["screen:view", "device:diagnostics"]);
  });

  it("never exposes arbitrary shell or device formatting", () => {
    expect(SUPPORT_ACTION_POLICY.FORMAT_DEVICE.supported).toBe(false);
    expect(SUPPORT_ACTION_POLICY.FORMAT_DEVICE.risk).toBe("PROHIBITED");
    expect(actionAllowedBySession("FORMAT_DEVICE", ["app:execute"]).allowed).toBe(false);
    expect(Object.keys(SUPPORT_ACTION_POLICY)).not.toContain("RUN_SHELL");
  });

  it("binds each command to a capability approved by the subscriber", () => {
    expect(actionAllowedBySession("COLLECT_DIAGNOSTICS", []).allowed).toBe(false);
    expect(actionAllowedBySession("COLLECT_DIAGNOSTICS", ["device:diagnostics"]).allowed).toBe(true);
    expect(actionAllowedBySession("UNLINK_INTEGRATION", ["app:execute"]).allowed).toBe(false);
    expect(actionAllowedBySession("UNLINK_INTEGRATION", ["integration:manage"]).allowed).toBe(true);
  });

  it("requires a fresh customer decision for every modifying command", () => {
    for (const policy of Object.values(SUPPORT_ACTION_POLICY)) {
      if (policy.risk !== "READ_ONLY") expect(policy.customerApprovalPerAction).toBe(true);
    }
  });
});

describe("platform support identity", () => {
  it("parses only positive safe integer ids", () => {
    expect(Array.from(parsePlatformSupportUserIds("4, 7,0,-2,bad,7"))).toEqual([4, 7]);
  });

  it("does not convert tenant admin role into support authority", () => {
    expect(isPlatformSupportIdentity({ id: 4, role: "admin" }, "7")).toBe(false);
    expect(isPlatformSupportIdentity({ id: 7, role: "user" }, "7")).toBe(true);
    expect(isPlatformSupportIdentity({ id: 7, role: "disabled" }, "7")).toBe(false);
  });
});

