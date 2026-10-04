import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sectorTemplate } from "./sectorTemplates/registry";

const factoryUi = readFileSync(new URL("../client/src/pages/locations/Factories.tsx", import.meta.url), "utf8");
const navigation = readFileSync(new URL("../client/src/navigation/enterpriseNavigation.ts", import.meta.url), "utf8");

describe("factory focused runtime", () => {
  it("keeps AI as an explicit factory capability", () => {
    expect(sectorTemplate("FACTORY").modules).toContain("ai_services");
  });

  it("reads production, AI and connector state from real server procedures", () => {
    expect(factoryUi).toContain("trpc.manufacturing.readiness.useQuery");
    expect(factoryUi).toContain("trpc.chat.catalog.useQuery");
    expect(factoryUi).toContain("trpc.integrations.connectionCenter.useQuery");
    expect(factoryUi).toContain("canClaimLiveService");
  });

  it("does not expose unrelated sector destinations in the factory shell", () => {
    expect(navigation).toContain('"ai-business-services"');
    expect(navigation).toContain('"manufacturing"');
    expect(navigation).not.toContain('FACTORY_OPERATION_IDS = new Set(["dashboard", "workspace"');
  });
});
