import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("AI governance UI wiring", () => {
  it("does not expose browser key storage or the closed unscoped orchestrator", () => {
    const sector = readFileSync(resolve(__dirname, "../client/src/pages/sectors/AISector.tsx"), "utf8");
    const settings = readFileSync(resolve(__dirname, "../client/src/pages/AISettingsPage.tsx"), "utf8");
    const routes = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf8");

    expect(sector).not.toContain("aiOrchestrator");
    expect(sector).not.toContain('from "wouter"');
    expect(settings).not.toContain("localStorage");
    expect(settings).not.toContain("type=\"password\"");
    expect(routes).toContain('<Route path="sectors/ai/*" element={<AISector />} />');
  });
});
