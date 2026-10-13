import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.HRB_E2E_BASE_URL;
if (!baseURL) throw new Error("HRB_E2E_BASE_URL_REQUIRED");
const parsed = new URL(baseURL);
if (parsed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsed.hostname)) {
  throw new Error("HRB_E2E_REQUIRES_HTTPS_OR_LOOPBACK");
}
if (parsed.hostname === "hrb.it.com" || parsed.hostname.endsWith(".hrb.it.com")) {
  throw new Error("HRB_E2E_PRODUCTION_FORBIDDEN: use an isolated staging environment");
}

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 45_000,
  expect: { timeout: 12_000 },
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  forbidOnly: !!process.env.CI,
  reporter: [["list"], ["html", { open: "never", outputFolder: "artifacts/playwright-report" }]],
  outputDir: "artifacts/playwright-results",
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure", video: "retain-on-failure" },
  projects: [
    { name: "chromium", grepInvert: /@mobile/, use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", grepInvert: /@mobile/, use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", grepInvert: /@mobile/, use: { ...devices["Desktop Safari"] } },
    {
      name: "mobile-webkit",
      grep: /@mobile/,
      use: { ...devices["iPhone 13"], serviceWorkers: "block" },
    },
  ],
});
