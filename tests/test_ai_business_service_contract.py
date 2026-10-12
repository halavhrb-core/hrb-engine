from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_customer_ai_is_service_action_only_not_chat():
    contract = read("shared/ai-business-services.ts")
    chat = read("server/routers/chat.ts")
    sector = read("client/src/pages/sectors/AISector.tsx")

    assert '"OPINION", "PROPOSE", "PREPARE", "EXECUTE"' in contract
    assert 'surface: "SERVICE_ACTION_ONLY"' in contract
    assert "conversationalChat: false" in contract
    assert "export const chatRouter = aiBusinessServicesRouter" in chat
    assert "send:" not in chat
    assert "history:" not in chat
    assert "MessageSquare" not in sector
    assert "المساعد العام" not in sector
    assert "لا توجد دردشة" in sector


def test_ai_service_entitlement_is_separate_and_server_authoritative():
    modules = read("shared/enterprise-modules.ts")
    rbac = read("server/auth/rbac.ts")
    guard = read("client/src/components/RouteGuard.tsx")
    roles = read("client/src/pages/admin/Roles.tsx")
    sector_hub = read("client/src/pages/SectorHub.tsx")
    navigation = read("client/src/navigation/enterpriseNavigation.ts")
    owner_routes = read("shared/platform-owner-routes.ts")

    assert '"ai_services"' in modules
    assert 'kind: "service"' in modules
    assert '"/sectors/ai": "ai_services"' in rbac
    assert 'if (normalized.startsWith("/sectors/ai/")) return "ai_services"' in rbac
    assert "if (isPlatformOwnerRoute(route)) return false;" in rbac
    assert "isPlatformOwnerIdentity" in rbac
    assert 'if (normalized === "/sectors/ai") return "ai_services"' in rbac
    assert 'const aiServiceRoute = guardedRoute === "/sectors/ai"' in guard
    assert 'const effectiveModuleCode: ModuleCode | undefined = aiServiceRoute ? "ai_services" : moduleCode' in guard
    assert "effectivePlatformOwnerOnly = aiServiceRoute ? false : platformOwnerOnly" in guard
    assert 'if (normalized === "/sectors/ai") return false' in owner_routes
    assert 'if (normalized.startsWith("/sectors/ai/")) return true' in owner_routes
    assert '"ai_services"' in roles
    assert '"ai_services_prepare"' in roles
    assert '"ai_services_execute"' in roles
    assert '"ai_services_approve"' in roles
    assert 'moduleCode: "ai_services"' in sector_hub
    assert 'permission: "ai_services"' in sector_hub
    assert 'path: "/sectors/ai"' in navigation
    assert 'requiredModule: "ai_services"' in navigation
    assert 'requiredPermissions: ["ai_services"]' in navigation


def test_ai_service_router_gates_data_modes_and_external_effects():
    router = read("server/routers/aiBusinessServices.ts")
    rbac = read("server/auth/rbac.ts")
    migration = read("drizzle/0060_ai_business_service_actions.sql")

    assert 'enterpriseProcedure("ai_services", "ai_services")' in router
    assert 'admittedEnterpriseProcedure("ai_services", "ai_services")' in router
    assert 'if (mode === "PREPARE") return "ai_services_prepare"' in router
    assert 'if (mode === "EXECUTE") return "ai_services_execute"' in router
    assert 'assertModePermission(input.mode, ctx.enterpriseAccess.permissions)' in router
    assert 'admittedEnterpriseProcedure("ai_services", "ai_services_approve")' in router
    assert '"ai_services_prepare", "ai_services_execute", "ai_services_approve"' in rbac
    assert 'assertUserConsent(tenantId, userId, "ai_external_processing")' in router
    assert "assertExternalTextAllowed" in router
    assert 'input.mode === "EXECUTE" && service.executionPolicy === "APPROVAL_GATED_EXTERNAL_EFFECT"' in router
    assert 'status = \'APPROVED_PENDING_DISPATCH\'' in router
    assert "AWAITING_APPROVAL" in migration
    assert "UNIQUE (tenant_id, idempotency_key)" in migration


def test_fib_policy_fails_closed_and_forbids_customer_chat():
    config = read("config/hrb-fib.yaml")

    assert "surface: service_action_only" in config
    assert "conversational_chat: forbidden" in config
    assert "unstructured_model_output: fail_closed" in config
    assert "external_effect_execution: approval_gated" in config
    assert "package_activation_required: true" in config
    assert "rbac_required: true" in config
    assert "legal_data_admission_required: true" in config
    assert "tenant_isolation_required: true" in config
    assert "cross_module_read: forbidden_without_source_module_permission" in config
    assert "prepare: ai_services_prepare" in config
    assert "execute: ai_services_execute" in config
    assert "approve_external_effect: ai_services_approve" in config
