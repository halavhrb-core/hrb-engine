import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MARKETING_SERVICE_PATHS } from "../shared/marketingReturn";

const read = (name: string) => readFileSync(resolve(process.cwd(), name), "utf8");
const login = read("client/src/pages/LoginPage.tsx");
const landing = read("client/src/pages/LandingPage.tsx");
const googleSignup = read("server/_core/googleSignupRoutes.ts");
const microsoft = read("server/_core/microsoftOAuth.ts");
const regularOAuth = read("server/auth/router.ts");
const app = read("client/src/App.tsx");
const subscriberGate = read("client/src/pages/SubscriberJourneyGate.tsx");
const activation = read("client/src/pages/ActivationJourneyPage.tsx");
const smartCapture = read("client/src/pages/SmartCapturePage.tsx");
const spatial = read("server/routers/smartCaptureSpatial.ts");

describe("marketing service -> identity -> verified tenant -> guarded module", () => {
  it("uses real protected card routes with one shared allowlist", () => {
    for (const path of MARKETING_SERVICE_PATHS) {
      expect(landing).toContain('workspacePath: "' + path + '"');
      expect(app).toContain('path="' + path.slice(1) + '"');
    }
    expect(app).toContain('<Route path="subscriber" element={<SubscriberJourneyGate />} />');
    expect(app).toContain('<Route element={<RouteGuard moduleCode="dashboard" />}>');
  });

  it("keeps email subscriber selection, and transmits both federated methods through signed transaction", () => {
    expect(login).toContain("resolveMarketingReturnTarget(redirectTo, requested, window.location.origin)");
    expect(login).toContain('url.searchParams.set("next", next)');
    expect(login).toContain('oauthLoginHref("/api/auth/oauth/google")');
    expect(login).toContain("oauthLoginHref(microsoft.data.url)");
    expect(googleSignup).toContain("next: marketingServiceTarget(req.query.next)");
    expect(googleSignup).toContain("next?: string | null");
    expect(googleSignup).toContain("postAuthMarketingPath(subscriber.redirectTo, transaction.next)");
    expect(googleSignup).toContain("jwtVerify(value, secretKey()");
    expect(microsoft).toContain("next: marketingServiceTarget(req.query.next)");
    expect(microsoft).toContain("postAuthMarketingPath(subscriber.redirectTo, transaction.next)");
    expect(microsoft).toContain("postAuthMarketingPath(postLoginPathForIdentity(identity), transaction.next)");
    expect(microsoft).toContain("jwtVerify(value, secretKey()");
    expect(regularOAuth).toContain("next: marketingServiceTarget(req.query.next)");
    expect(regularOAuth).toContain("postAuthMarketingPath(postLoginPathForIdentity({");
  });

  it("retains verified-identity plus legal-admission gate and final RBAC protection", () => {
    expect(subscriberGate).toContain('const verified = status === "VERIFIED"');
    expect(subscriberGate).toContain("journey.data?.realDataAllowed === true");
    expect(subscriberGate).toContain("requestedNext ??");
    expect(subscriberGate).toContain("marketingServiceTarget(");
    expect(activation).toContain("journey.data?.realDataAllowed");
    expect(activation).toContain('navigate("/smart-capture")');
    expect(app).toContain('RouteGuard moduleCode="dashboard"');
    expect(app).toContain('RouteGuard moduleCode="monitoring"');
  });

  it("renders a responsive device checklist but does not claim a live connection", () => {
    expect(subscriberGate).toContain("sm:grid-cols-2");
    expect(smartCapture).toContain("md:grid-cols-2");
    expect(smartCapture).toContain("اتصال الأجهزة المتحقق منه");
    expect(smartCapture).toContain("حفظ ملف الموقع وخطة التجهيز (JSON)");
    expect(spatial).toContain("equipment_plan: buildSiteEquipmentPlan(zoneReports)");
    expect(spatial).toContain("measurementSource: zone.measurement_source");
    expect(spatial).toContain("device_connection_percent: null");
  });
});
