import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const landing = readFileSync(resolve(here, "LandingPage.tsx"), "utf8");
const app = readFileSync(resolve(here, "../App.tsx"), "utf8");
const login = readFileSync(resolve(here, "LoginPage.tsx"), "utf8");

const journeys = [
  "/sectors/manufacturing",
  "/retail",
  "/sectors/agriculture",
  "/monitoring/cameras",
  "/logistics/tracking",
  "/automation-center",
];

describe("Marketing cards link to real guarded HRB workspaces", () => {
  it.each(journeys)("%s has a matching registered application route", path => {
    expect(landing).toContain(`workspacePath: "${path}"`);
    expect(app).toContain(`path="${path.slice(1)}"`);
  });

  it("requires account creation and resumes with the server-guarded destination", () => {
    expect(landing).toContain('to={"/login?mode=signup&next=" + encodeURIComponent(item.workspacePath)}');
    expect(login).toContain("resolveMarketingReturnTarget");
  });

  it("preserves retail closure verification before authenticated access", () => {
    expect(landing).toContain("closure.resolveBootstrap.useQuery");
    expect(landing).toContain('bootstrap.data.state === "EXPIRED"');
    expect(landing).toContain("retailClosureToken");
  });
});
