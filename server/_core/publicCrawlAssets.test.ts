import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HRB_PUBLIC_HOME } from "../../shared/publicHomepageSeo";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const robots = readFileSync(resolve(root, "client/public/robots.txt"), "utf8");
const sitemap = readFileSync(resolve(root, "client/public/sitemap.xml"), "utf8");
const vite = readFileSync(resolve(root, "vite.config.ts"), "utf8");
const staticServer = readFileSync(resolve(root, "server/_core/vite.ts"), "utf8");

describe("real public crawl assets, not SPA fallback", () => {
  it("publishes a plain-text robots.txt with the exact sitemap URL", () => {
    expect(robots).toMatch(/^User-agent:\s*\*/);
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Sitemap: https://hrb.it.com/sitemap.xml");
    for (const protectedPath of ["/api/", "/login", "/dashboard", "/admin"]) {
      expect(robots).toContain("Disallow: " + protectedPath);
    }
    expect(robots.toLowerCase()).not.toContain("<!doctype html>");
  });

  it("publishes XML sitemap limited to publicly indexable, real pages", () => {
    expect(sitemap).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    expect(sitemap).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect(sitemap).toContain("<loc>" + HRB_PUBLIC_HOME.url + "</loc>");
    expect((sitemap.match(/<loc>/g) ?? [])).toHaveLength(1);
    expect(sitemap).not.toMatch(/\/(?:login|admin|dashboard|api)\b/);
  });

  it("Vite copies client/public assets before the static SPA fallback", () => {
    expect(vite).toContain('publicDir: path.resolve(import.meta.dirname, "client", "public")');
    expect(staticServer.indexOf("app.use(express.static(distPath))"))
      .toBeLessThan(staticServer.indexOf('app.use("*", (_req, res) =>'));
  });
});
