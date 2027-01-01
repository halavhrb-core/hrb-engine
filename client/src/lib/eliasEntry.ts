type Workspace = {
  tenant: { id: string; status: string };
  access: { shell: string; isPlatformOwner: boolean; permissions: readonly string[] };
  enabledModules: readonly string[];
};

// This only selects the first screen. RouteGuard must still obtain the server's
// /advisor decision before mounting any tenant queries.
export function customerChatHome(scope: string | undefined, workspace?: Workspace) {
  return scope === "business"
    && workspace?.access.isPlatformOwner === false
    && (workspace.access.shell === "TENANT_ADMIN" || workspace.access.shell === "TENANT_USER")
    && !!workspace.tenant.id && workspace.tenant.id !== "platform"
    && workspace.tenant.status === "active"
    && workspace.enabledModules.includes("dashboard")
    && workspace.access.permissions.includes("dashboard");
}

// A missing URLSearchParams value is null. Explicit next links, sign-up,
// activation and the platform owner's destination keep their existing flow.
export function isCustomerLoginDefault(scope: string | undefined, target: unknown, next: unknown) {
  return scope === "business" && next === null && (target === "/dashboard" || target === "/admin");
}
