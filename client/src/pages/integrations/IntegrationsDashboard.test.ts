import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { INTEGRATION_CATALOG } from "@shared/integration-catalog";

vi.mock("@/lib/trpc", async () => {
  const { INTEGRATION_CATALOG } = await import("@shared/integration-catalog");
  const { FABRIC_SERVICES } = await import("@shared/integration-fabric");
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
        serviceCenter: { useQuery: () => ({ data: FABRIC_SERVICES.map(service => ({...service,receipt:null,nativeAllowed:true,state:"available",operationalAcceptance:"UNVERIFIED"})) }) },
        selectServicePath: { useMutation: () => ({ isPending: false }) },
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
  it("shows Madar account links to the owner only, separately from the tenant service choices", () => {
    vi.stubEnv("VITE_HRB_APP_SCOPE", "business");
    try {
      const owner = render(true, "/admin/integrations");
      const tenant = render(false, "/integrations");
      for (const id of ["gmail", "drive", "microsoft", "components"]) {
        expect(owner).toContain(`href="/admin/agent-console?connect=${id}"`);
      }
      expect(tenant).toContain("المكوّنات والربط");
      expect(tenant).toContain('aria-expanded="false"');
      expect(tenant).not.toContain('href="/admin/');
      expect(tenant).not.toContain("تشغيل متحقق");
      const supporting = render(false, "/integrations?supporting=1");
      expect(supporting).toContain('aria-expanded="true"');
      expect(supporting).toContain('data-testid="connector-microsoft"');
      expect(supporting).not.toContain('data-testid="connector-salla"');
    } finally {
      vi.unstubAllEnvs();
    }
  });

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
      const html = render(catalogOnly, catalogOnly ? "/admin/integrations" : "/integrations?service=commerce");
      const card = html.match(/<article\b[^>]*data-testid="connector-salla"[^>]*>[\s\S]*?<\/article>/)?.[0] ?? "";
      const link = card.match(/<a\b[^>]*href="https:\/\/s\.salla\.sa\/"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="noopener noreferrer"');
      expect(link).toContain("فتح موقع سلة (ليس تفويضًا)");
      expect(card).toContain("إعداد الربط مع HRB");
      expect(card).toContain(catalogOnly ? "دليل الإعداد" : "لم يبدأ الربط");
      expect(html).not.toContain("تفويض متحقق");
    }
  });

  it("renders all requested social destinations in both scopes with safe external links", () => {
    for (const owner of [true, false]) {
      const ownerHtml = owner ? render(true, "/admin/integrations") : "";
      for (const [id, url] of Object.entries({
        salla: "https://s.salla.sa/",
        tiktok: "https://www.tiktok.com/",
        snapchat: "https://web.snapchat.com/",
        whatsapp: "https://web.whatsapp.com/",
        instagram: "https://www.instagram.com/",
        telegram: "https://web.telegram.org/",
      })) {
        const html = owner ? ownerHtml : render(false, "/integrations?service=" + (id === "salla" ? "commerce" : "communications"));
        expect(html).toContain('data-testid="connector-' + id + '"');
        expect(html).toContain('href="' + url + '"');
      }
      expect(owner ? ownerHtml : render(false, "/integrations?service=communications")).toContain('rel="noopener noreferrer"');
      expect(ownerHtml).not.toContain("اتصال ناجح");
    }
  });

  it("starts with business services and reveals only sources for the selected service", () => {
    const html = render(false, "/integrations");
    for (const id of ["accounting", "commerce", "communications", "vision", "fleet"]) expect(html).toContain('data-testid="service-' + id + '"');
    expect(html).not.toContain("TikTok");
    expect(html).not.toContain("Hik-Connect");
    expect(html).not.toContain('href="/admin/tenants"');
    const selected = render(false, "/integrations?service=accounting");
    expect(selected).toContain("اربط الموجود");
    expect(selected).toContain("ابدأ من HRB");
    expect(selected).not.toContain('data-testid="connector-salla"');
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
