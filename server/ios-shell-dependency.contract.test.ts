import { existsSync, readFileSync } from "node:fs";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rootPackage = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
);
const workflow = readFileSync(
  new URL("../.github/workflows/ios-shell-ci.yml", import.meta.url),
  "utf8"
);
const generateScript = readFileSync(
  new URL("../native/ios-shell/scripts/generate-ios.mjs", import.meta.url),
  "utf8"
);

describe("iOS shell dependency reproducibility", () => {
  it("commits a native package lockfile", () => {
    expect(
      existsSync(
        new URL("../native/ios-shell/package-lock.json", import.meta.url)
      )
    ).toBe(true);
  });

  it("installs locked native dependencies before root ios generation", () => {
    expect(rootPackage.scripts["ios:deps"]).toContain(
      "npm --prefix native/ios-shell ci"
    );
    expect(rootPackage.scripts["ios:generate"]).toContain("npm run ios:deps");
  });

  it("uses npm ci in the iOS CI job instead of generating a lockfile", () => {
    expect(workflow).toContain("npm ci --ignore-scripts --no-audit --no-fund");
    expect(workflow).not.toContain("npm install --package-lock-only");
  });

  it("writes required Info.plist entries cross-platform", () => {
    expect(generateScript).toContain("ensurePlistEntry");
    expect(generateScript).toContain('"WKAppBoundDomains"');
    expect(generateScript).toContain('"CFBundleURLTypes"');
    expect(generateScript).not.toContain(
      'process.platform === "darwin" && existsSync(plist)'
    );
  });
});
