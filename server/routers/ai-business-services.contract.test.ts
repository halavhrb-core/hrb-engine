import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const serviceContract = readFileSync(resolve(__dirname, '../../shared/ai-business-services.ts'), 'utf8');
const serviceRouter = readFileSync(resolve(__dirname, './aiBusinessServices.ts'), 'utf8');
const aiSector = readFileSync(resolve(__dirname, '../../client/src/pages/sectors/AISector.tsx'), 'utf8');
const app = readFileSync(resolve(__dirname, '../../client/src/App.tsx'), 'utf8');
const rbac = readFileSync(resolve(__dirname, '../auth/rbac.ts'), 'utf8');
const onboarding = readFileSync(resolve(__dirname, './businessOnboarding.ts'), 'utf8');

describe('HRB AI business services product contract', () => {
  it('keeps customer AI as service actions rather than provider chat', () => {
    expect(serviceContract).toContain('surface: "SERVICE_ACTION_ONLY"');
    expect(serviceContract).toContain('conversationalChat: false');
    expect(serviceContract).toContain('providerIdentityVisible: false');
    expect(aiSector).toContain('لا توجد دردشة مع نموذج ذكاء اصطناعي');
    expect(aiSector).toContain('MODE_LABELS');
    expect(aiSector).toContain('OPINION');
    expect(aiSector).toContain('PROPOSE');
    expect(aiSector).toContain('PREPARE');
    expect(aiSector).toContain('EXECUTE');
  });

  it('offers basic, advanced and add-on growth services with dynamic inputs', () => {
    expect(serviceContract).toContain('export type AiServiceTier = "BASIC" | "ADVANCED" | "ADD_ON"');
    expect(serviceContract).toContain('inputFields: readonly AiServiceInputField[]');
    expect(serviceContract).toContain('"feasibility-study"');
    expect(serviceContract).toContain('"expansion-feasibility"');
    expect(serviceContract).toContain('"customer-account-setup"');
    expect(serviceContract).toContain('"landing-page"');
    expect(serviceContract).toContain('"business-website"');
    expect(serviceContract).toContain('"social-media-management"');
    expect(serviceContract).toContain('"social-media-publishing"');
    expect(serviceContract).toContain('"augmented-reality-experience"');
    expect(serviceContract).toContain('"virtual-reality-showroom"');
    expect(aiSector).toContain('TIER_LABELS[service.tier]');
    expect(aiSector).toContain('selectedService.inputFields.map');
    expect(aiSector).toContain('missingRequired');
  });

  it('fails closed on required inputs before calling any model', () => {
    const serviceLookup = serviceRouter.indexOf('const service = getAiBusinessService(input.serviceId)');
    const requiredGate = serviceRouter.indexOf('const missingRequiredInputs = service.inputFields');
    const modelCall = serviceRouter.indexOf('const completion = await hrbChatCompletion');
    expect(serviceLookup).toBeGreaterThanOrEqual(0);
    expect(requiredGate).toBeGreaterThan(serviceLookup);
    expect(modelCall).toBeGreaterThan(requiredGate);
    expect(serviceRouter).toContain('code: "BAD_REQUEST"');
    expect(serviceRouter).toContain('assertModePermission(input.mode, ctx.enterpriseAccess.permissions)');
  });

  it('keeps external-effect execution approval gated and tenant scoped', () => {
    expect(serviceContract).toContain('APPROVAL_GATED_EXTERNAL_EFFECT');
    expect(serviceRouter).toContain('status = \'APPROVED_PENDING_DISPATCH\'');
    expect(serviceRouter).toContain('AND tenant_id = ${tenantId}');
    expect(serviceRouter).toContain('requiredPermission: "ai_services_approve"');
    expect(serviceRouter).toContain('approval_required = true');
  });

  it('routes the AI service surface and every subroute by tenant ai_services RBAC', () => {
    expect(app).toContain('<Route element={<RouteGuard moduleCode="ai_services" />}>');
    expect(app).toContain('<Route path="sectors/ai/*" element={<AISector />} />');
    const aiGuard = app.indexOf('<Route element={<RouteGuard moduleCode="ai_services" />}>');
    const aiRoute = app.indexOf('<Route path="sectors/ai/*" element={<AISector />} />');
    const nextClose = app.indexOf('</Route>', aiGuard);
    expect(aiRoute).toBeGreaterThan(aiGuard);
    expect(aiRoute).toBeLessThan(nextClose);
    const ownerGuard = app.indexOf('<Route element={<RouteGuard moduleCode="admin" platformOwnerOnly />}>', nextClose);
    const ownerClose = app.indexOf('</Route>', ownerGuard);
    expect(app.slice(ownerGuard, ownerClose)).not.toContain('sectors/ai');
    expect(rbac).toContain('"/sectors/ai": "ai_services"');
    expect(rbac).toContain('if (normalized.startsWith("/sectors/ai/")) return "ai_services";');
    expect(rbac).not.toContain('if (normalized.startsWith("/sectors/ai/")) return "admin";');
  });

  it('gives future default roles graduated AI capabilities without rewriting existing roles', () => {
    const ownerLine = onboarding.match(/\["business_owner"[^\n]+/)?.[0] ?? '';
    const generalLine = onboarding.match(/\["general_manager"[^\n]+/)?.[0] ?? '';
    const branchLine = onboarding.match(/\["branch_manager"[^\n]+/)?.[0] ?? '';
    expect(ownerLine).toContain('"ai_services"');
    expect(ownerLine).toContain('"ai_services_prepare"');
    expect(ownerLine).toContain('"ai_services_execute"');
    expect(ownerLine).toContain('"ai_services_approve"');
    expect(generalLine).toContain('"ai_services_execute"');
    expect(generalLine).not.toContain('"ai_services_approve"');
    expect(branchLine).toContain('"ai_services_prepare"');
    expect(branchLine).not.toContain('"ai_services_execute"');
    expect(branchLine).not.toContain('"ai_services_approve"');
    expect(onboarding).toContain('ON CONFLICT DO NOTHING');
  });
});
