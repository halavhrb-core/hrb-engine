// Never select a product from a URL parameter, user profile or integration flag.
export function assertBusinessContext(scope, dev, browser) {
  const { location, document } = browser;
  const markers = document.querySelectorAll('meta[name="hrb-app-scope"]');
  const local = dev === true && ["http:", "https:"].includes(location.protocol) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const native = location.protocol === "capacitor:" && location.host === "localhost" &&
    browser.__HRB_NATIVE_SHELL__ === true;
  if (scope !== "business" || markers.length !== 1 || markers[0].content !== scope ||
      !(location.origin === "https://hrb.it.com" || local || native)) {
    document.body.replaceChildren("تعذّر فتح مَدار الأعمال على هذا النطاق.");
    throw new Error("HRB Business scope mismatch");
  }
}
