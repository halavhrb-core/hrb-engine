import { describe, expect, it } from "vitest";
import { safeNativeDeepLinkPath } from "./nativeRuntime";

describe("HRB native deep-link boundary", () => {
  it("allows only HRB app links to explicit safe routes", () => {
    expect(safeNativeDeepLinkPath("hrb://app/settings")).toBe("/settings");
    expect(safeNativeDeepLinkPath("hrb://app/tasks/123?source=push")).toBe("/tasks/123?source=push");
  });

  it("rejects external, privileged and malformed destinations", () => {
    expect(safeNativeDeepLinkPath("https://hrb.it.com/settings")).toBeNull();
    expect(safeNativeDeepLinkPath("hrb://evil/settings")).toBeNull();
    expect(safeNativeDeepLinkPath("hrb://app/admin/source-manager")).toBeNull();
    expect(safeNativeDeepLinkPath("not-a-url")).toBeNull();
  });
});
