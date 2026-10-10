import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import CustomerConnectionSetup from "./CustomerConnectionSetup";
import { getIntegrationCatalogEntry } from "@shared/integration-catalog";

describe("direct camera authorization screen", () => {
  it("renders without a tRPC provider, password inputs or a saved-request form", () => {
    const entry = getIntegrationCatalogEntry("hik_connect")!;
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        {},
        createElement(CustomerConnectionSetup, { entry, onClose: () => {} }),
      ),
    );
    expect(html).toContain("تفويض الكاميرات والبث الحي");
    expect(html).toContain("disabled");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("حفظ طلب ربط الكاميرات");
    expect(html).toContain('href="/monitoring/cameras"');
    expect(html).toContain('href="/support?topic=cameras"');
    expect(html).toContain("الحفظ والرجوع للتسجيلات");
    expect(html).not.toContain("دون رفع أو حفظ");
  });
  it("keeps owner camera setup on platform routes without tenant support links", () => {
    const entry = getIntegrationCatalogEntry("hik_connect")!;
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        {},
        createElement(CustomerConnectionSetup, {
          entry,
          catalogOnly: true,
          onClose: () => {},
        }),
      ),
    );
    expect(html).toContain('href="/admin/tenants"');
    expect(html).not.toContain('href="/monitoring/cameras"');
    expect(html).not.toContain('href="/support');
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<form");
  });
});
