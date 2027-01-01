import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HRB_PUBLIC_FAQS, HRB_PUBLIC_HOME, HRB_PUBLIC_SERVICES } from "../../shared/publicHomepageSeo";
import { renderPublicHomepageHtml } from "./publicHomepageSeo";

const dir = dirname(fileURLToPath(import.meta.url));
const template = readFileSync(resolve(dir, "../../apps/business/index.html"), "utf8");
const landing = readFileSync(resolve(dir, "../../client/src/pages/LandingPage.tsx"), "utf8");
const app = readFileSync(resolve(dir, "../../client/src/App.tsx"), "utf8");
const serverMount = readFileSync(resolve(dir, "vite.ts"), "utf8");
const sw = readFileSync(resolve(dir, "../../client/public/sw.js"), "utf8");
const homepage = renderPublicHomepageHtml(template, "/");

describe("HRB indexable public homepage", () => {
  it("provides exactly one SEO title, descriptive metadata and canonical on /", () => {
    expect((homepage.match(/<title>/g) ?? [])).toHaveLength(1);
    expect(homepage).toContain("<title>" + HRB_PUBLIC_HOME.title + "</title>");
    expect(homepage).toContain('name="description"');
    expect(homepage).toContain('rel="canonical" href="https://hrb.it.com/"');
    expect(homepage).toContain('property="og:title"');
    expect(homepage).toContain('property="og:description"');
    expect(homepage).toContain('property="og:image"');
    expect(homepage).toContain('name="twitter:card"');
  });

  it("publishes a valid real 1200x630 PNG social preview and links to it", () => {
    const png = readFileSync(resolve(dir, "../../client/public/hrb-social.png"));
    expect(png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))).toBe(true);
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(homepage).toContain('content="https://hrb.it.com/hrb-social.png"');
  });

  it("returns genuine text, headings and service links without JavaScript", () => {
    expect(homepage).toContain('data-hrb-public-first-response="true"');
    expect((homepage.match(/<h1>/g) ?? [])).toHaveLength(1);
    expect(homepage).toContain("<h1>" + HRB_PUBLIC_HOME.heading + "</h1>");
    expect(homepage).toContain(HRB_PUBLIC_HOME.introduction);
    expect((homepage.match(/<h2>/g) ?? []).length).toBeGreaterThanOrEqual(2);
    for (const service of HRB_PUBLIC_SERVICES) {
      expect(homepage).toContain("<h3>" + service.title + "</h3>");
      expect(homepage).toContain(service.description);
      expect(homepage).toContain(encodeURIComponent(service.workspacePath));
      expect(app).toContain('path="' + service.workspacePath.slice(1) + '"');
    }
    for (const faq of HRB_PUBLIC_FAQS) {
      expect(homepage).toContain(faq.question);
      expect(homepage).toContain(faq.answer);
    }
  });

  it("uses visible facts for valid Organization, SoftwareApplication and FAQPage schemas", () => {
    const match = homepage.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const graph = JSON.parse(match![1]);
    expect(graph["@context"]).toBe("https://schema.org");
    expect(graph["@graph"].map((item: any) => item["@type"])).toEqual([
      "Organization", "SoftwareApplication", "FAQPage",
    ]);
    expect(graph["@graph"][0].url).toBe(HRB_PUBLIC_HOME.url);
    const qa = graph["@graph"][2].mainEntity;
    expect(qa).toHaveLength(5);
    for (const [index, faq] of HRB_PUBLIC_FAQS.entries()) {
      expect(qa[index].name).toBe(faq.question);
      expect(qa[index].acceptedAnswer.text).toBe(faq.answer);
    }
  });

  it("does not rewrite login, protected URLs or sensitive root links", () => {
    for (const path of [
      "/login", "/inventory/items", "/dashboard", "/api/health",
      "/?retailClosure=sensitive", "/?access_token=sensitive", "/?auth=ok",
      "/?code=sensitive&state=sensitive", "/?auth_error=denied",
    ]) {
      expect(renderPublicHomepageHtml(template, path)).toBe(template);
    }
    expect(renderPublicHomepageHtml(template, "/?utm_source=campaign"))
      .toContain('rel="canonical" href="https://hrb.it.com/"');
  });

  it("keeps the first-response copy synchronized with the visible landing page", () => {
    expect(landing).toContain("HRB_PUBLIC_HOME.heading");
    expect(landing).toContain("HRB_PUBLIC_HOME.introduction");
    expect(landing).toContain("HRB_PUBLIC_SERVICES.map");
    expect(landing).toContain("HRB_PUBLIC_FAQS.map");
    expect(landing).toContain('id="management"');
    expect(landing).toContain('id="faq"');
  });

  it("inserts first-response content before static SPA fallback and avoids PWA cache poisoning", () => {
    const root = serverMount.indexOf('app.get("/",');
    const assets = serverMount.indexOf("app.use(express.static(distPath))");
    expect(root).toBeGreaterThanOrEqual(0);
    expect(root).toBeLessThan(assets);
    expect(serverMount.slice(root, assets)).toContain("renderPublicHomepageHtml(template, url)");
    expect(serverMount).toContain("renderPublicHomepageHtml(page, url)");
    expect(sw).toContain('url.pathname === "/" && url.search === ""');
    expect(sw).toContain('const CACHE = "hrb-shell-v4-business";');
    expect(sw).toContain('key.startsWith("hrb-shell-") && key !== CACHE');
  });
});
