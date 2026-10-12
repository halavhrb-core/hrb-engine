import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { INTEGRATION_CATALOG } from "@shared/integration-catalog";

vi.mock("@/lib/trpc", async () => {
  const { INTEGRATION_CATALOG } = await import("@shared/integration-catalog");
  return {
    trpc: {
      integrations: {
        catalog: {
          useQuery: () => ({ data: { catalog: INTEGRATION_CATALOG } }),
        },
        connectionCenter: {
          useQuery: () => ({
            data: {
              catalog: INTEGRATION_CATALOG,
              connections: [],
              operationalReadiness: [],
            },
          }),
        },
        beginConnection: { useMutation: () => ({ isPending: false }) },
      },
      msOAuth: { getLoginUrl: { useQuery: () => ({}) } },
    },
  };
});

import IntegrationsDashboard from "./IntegrationsDashboard";

function render(catalogOnly: boolean, url: string) {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [url] },
      createElement(IntegrationsDashboard, { catalogOnly }),
    ),
  );
}

describe("integration page scope and deep links", () => {
  it("renders useful owner destinations without forbidden tenant shortcuts or invented connection status", () => {
    const html = render(true, "/admin/integrations");
    for (const path of [
      "/admin/platform/content",
      "/settings/ai-providers",
      "/admin/tenants",
      "/templates",
      "/admin/agent-console",
    ]) {
      expect(html).toContain(`href="${path}"`);
    }
    for (const path of [
      "/accounting",
      "/hr/employees",
      "/sectors/ai",
      "/advisor",
    ]) {
      expect(html).not.toContain(`href="${path}"`);
    }
    expect(html).toContain("دليل الإعداد");
    expect(html).not.toContain("لم يبدأ الربط");
  });

  it("opens the official Salla portal in both scopes without claiming a store connection", () => {
    for (const catalogOnly of [true, false]) {
      const html = render(catalogOnly, catalogOnly ? "/admin/integrations" : "/integrations");
      expect(html).toContain('href="https://s.salla.sa/"');
      expect(html).toContain("فتح سلة");
      expect(html).toContain("إعداد الربط مع HRB");
      expect(html).toContain(catalogOnly ? "دليل الإعداد" : "لم يبدأ الربط");
      expect(html).not.toContain("تفويض متحقق");
    }
  });

  it("renders all requested social destinations in both scopes with safe external links", () => {
    for (const owner of [true, false]) {
      const html = render(owner, owner ? "/admin/integrations" : "/integrations");
      for (const [id, url] of Object.entries({
        salla: "https://s.salla.sa/",
        tiktok: "https://www.tiktok.com/",
        snapchat: "https://web.snapchat.com/",
        whatsapp: "https://web.whatsapp.com/",
        instagram: "https://www.instagram.com/",
        telegram: "https://web.telegram.org/",
      })) {
        expect(html).toContain('data-testid="connector-' + id + '"');
        expect(html).toContain('href="' + url + '"');
      }
      expect(html).toContain('rel="noopener noreferrer"');
      expect(html).not.toContain("اتصال ناجح");
    }
  });

  it("preserves tenant business destinations and server connection states", () => {
    const html = render(false, "/integrations");
    for (const path of [
      "/accounting",
      "/hr/employees",
      "/sectors/ai",
      "/advisor",
    ]) {
      expect(html).toContain(`href="${path}"`);
    }
    expect(html).toContain("لم يبدأ الربط");
    expect(html).not.toContain('href="/admin/tenants"');
  });

  it("opens a requested camera setup directly in the owner scope", () => {
    const html = render(true, "/admin/integrations?connector=hik_connect");
    expect(html).toContain("تفويض الكاميرات والبث الحي");
    expect(html).not.toContain('href="/support');
    expect(html).not.toContain('href="/monitoring/cameras"');
  });

  it("offers recovery for an unknown connector instead of a blank setup", () => {
    const html = render(true, "/admin/integrations?connector=missing");
    expect(html).toContain('role="alert"');
    expect(html).toContain("خدمة الربط المطلوبة غير موجودة");
    expect(html).toContain("إغلاق الطلب");
    for (const entry of INTEGRATION_CATALOG)
      expect(html).toContain(entry.nameAr.replaceAll("&", "&amp;"));
  });
});
