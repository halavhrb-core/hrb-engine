import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { HRB_PUBLIC_SERVICES } from "../../../shared/publicHomepageSeo";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const landing = readFileSync(resolve(here, "LandingPage.tsx"), "utf8");
const app = readFileSync(resolve(here, "../App.tsx"), "utf8");
const login = readFileSync(resolve(here, "LoginPage.tsx"), "utf8");

const journeys = [
  "/sectors/manufacturing",
  ...HRB_PUBLIC_SERVICES.map(service => service.workspacePath),
  "/monitoring/cameras",
  "/logistics/tracking",
  "/automation-center",
];

describe("Marketing cards link to real guarded HRB workspaces", () => {
  it.each(journeys)("%s has a matching registered application route", path => {
    const paths = [...HRB_PUBLIC_SERVICES.map(service => service.workspacePath),
      ...Array.from(landing.matchAll(/workspacePath: "([^"]+)"/g), match => match[1])];
    expect(paths).toHaveLength(journeys.length);
    expect(paths.filter(candidate => candidate === path)).toHaveLength(1);
    expect(app).toContain(`path="${path.slice(1)}"`);
  });

  it("presents one set of Business controls and keeps farming within the signed-in shell", () => {
    expect(landing).not.toMatch(/مزارع|مزرع|زراع|agriculture|farms/i);
    expect(app).not.toContain('path="agri"');
    expect(app).toContain('<Route path="sectors/agriculture" element={<Farms />} />');
    expect(app).toContain('<Route element={<RouteGuard moduleCode="agriculture" />}>' );
    for (const token of ['navigate("/login")', 'navigate("/login?mode=signup")', "<InterfaceReader ", "<h1 "]) {
      expect(landing.split(token)).toHaveLength(2);
    }
    expect(login.split(/<InterfaceReader\s/)).toHaveLength(2);
    expect(landing).toContain('data-reader-skip=""');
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
