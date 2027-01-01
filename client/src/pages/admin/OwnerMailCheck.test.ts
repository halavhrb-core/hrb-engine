import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { WhatsAppReadiness } from "./OwnerMailCheck";

afterEach(() => vi.unstubAllGlobals());

function display(enabled: boolean) {
  vi.stubGlobal("React", React);
  return renderToStaticMarkup(React.createElement(WhatsAppReadiness, { value: {
    enabled, sender: true, template: true, recipients: false, webhook: false, testMode: false,
  } }));
}

it("shows configured WhatsApp without claiming delivery or displaying test-only requirements", () => {
  const html = display(true);
  expect(html).toContain("مهيّأ للأعضاء العاديين الذين ربطوا أرقامهم");
  expect(html).toContain("لم يُتحقق من وصول الرمز");
  expect(html).not.toContain("وضع الاختبار");
});

it("keeps the diagnostics when login is disabled despite a configured sender", () => {
  const html = display(false);
  expect(html).toContain("الدخول عبر واتساب متوقف");
  expect(html).toContain("وضع الاختبار");
  expect(html).toContain("غير مكتمل");
});
