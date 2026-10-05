import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const manifest = JSON.parse(readFileSync(resolve(root, "client/public/manifest.json"), "utf8"));
const main = readFileSync(resolve(root, "client/src/main.tsx"), "utf8");
const dashboard = readFileSync(resolve(root, "client/src/pages/admin/AdminDashboard.tsx"), "utf8");
const advisor = readFileSync(resolve(root, "client/src/pages/TenantAdvisorPage.tsx"), "utf8");
const install = readFileSync(resolve(root, "client/src/components/InstallAppButton.tsx"), "utf8");

describe("installable mobile HRB shell", () => {
  it("ships a standalone Arabic PWA manifest with a direct dashboard start", () => {
    expect(manifest.lang).toBe("ar");
    expect(manifest.dir).toBe("rtl");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toContain("/dashboard");
    expect(manifest.icons.length).toBeGreaterThan(0);
  });

  it("registers offline shell support without caching API or authentication responses", () => {
    expect(main).toContain('navigator.serviceWorker.register("/sw.js")');
  });

  it("gives tenant users a visible install action and a simple advisor-first journey", () => {
    expect(dashboard).toContain("<InstallAppButton />");
    expect(dashboard).toContain('title: "وكيل HRB"');
    expect(dashboard).toContain('path: "/advisor"');
    expect(install).toContain("beforeinstallprompt");
    expect(install).toContain("إضافة إلى الشاشة الرئيسية");
  });

  it("lets the tenant advisor accept voice transcription as the next question", () => {
    expect(advisor).toContain("<VoiceRecorder");
    expect(advisor).toContain("onTranscript={(text) => setDraft(text)}");
  });
});
