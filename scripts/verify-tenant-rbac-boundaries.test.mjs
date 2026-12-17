import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("tenant admin composes the authenticated tenant boundary before role checks", () => {
  const trpc = source("server/_core/trpc.ts");
  const start = trpc.indexOf("export const adminProcedure");
  const end = trpc.indexOf("export const platformOwnerProcedure", start);
  assert.ok(start > 0 && end > start);
  const boundary = trpc.slice(start, end);
  assert.match(boundary, /adminProcedure\s*=\s*tenantProcedure\.use/);
  assert.match(boundary, /opts\.ctx\.user\.role\s*!==\s*"admin"/);
  assert.match(boundary, /!isTenantAdminRole\(opts\.ctx\.user\.tenantRole\)/);
  assert.doesNotMatch(boundary, /t\.procedure\.use/);
});

test("enterprise admin composes tenant admin before module permission checks", () => {
  const trpc = source("server/_core/trpc.ts");
  const start = trpc.indexOf("export function enterpriseAdminProcedure");
  assert.ok(start > 0);
  const boundary = trpc.slice(start);
  assert.match(boundary, /return adminProcedure\.use/);
  assert.match(boundary, /assertEnterpriseAccess\(/);
  assert.doesNotMatch(boundary, /return t\.procedure\.use/);
});

test("global Microsoft, private-agent and monitor routes require platform owner", () => {
  for (const path of [
    "server/routers/msOAuth.ts",
    "server/routers/sourceAgent.ts",
    "server/routers/platformMonitor.ts",
  ]) {
    const content = source(path);
    assert.match(content, /platformOwnerProcedure/, path);
    assert.doesNotMatch(content, /adminProcedure/, path);
  }
});

test("tenant package self-service cannot select another tenant", () => {
  const modules = source("server/routers/modules.ts");
  const start = modules.indexOf("activateCurrentTenantModule:");
  const end = modules.indexOf("tenantConfig: platformOwnerProcedure", start);
  assert.ok(start > 0 && end > start);
  const procedure = modules.slice(start, end);
  assert.match(procedure, /adminProcedure/);
  assert.match(procedure, /findTenantForUser\(db, ctx\.user\.tenantId\)/);
  assert.doesNotMatch(procedure, /ctx\.user\.role\s*!==\s*"admin"/);
  assert.doesNotMatch(procedure, /tenantId:\s*z\.string/);
});

test("module access and shell never derive tenant admin from the global role alone", () => {
  const modules = source("server/routers/modules.ts");
  assert.match(
    modules,
    /const isTenantAdmin = role === "admin" && isTenantAdminRole\(tenantRole\)/,
  );
  assert.match(
    modules,
    /ctx\.user\.role === "admin" && isTenantAdminRole\(ctx\.user\.tenantRole\)/,
  );
  assert.doesNotMatch(modules, /role === "admin" \? "admin" : tenantRole/);
});

test("object storage derives and validates keys under the authenticated tenant prefix", () => {
  const storage = source("server/routers/storagePresign.ts");
  assert.match(storage, /const prefix = `tenants\/\$\{tenantId\}\//);
  assert.match(storage, /!key\.startsWith\(prefix\)/);
  assert.match(storage, /const key = `tenants\/\$\{ctx\.tenantId\}\/files\//);
  assert.match(storage, /requireTenantStorageKey\(ctx\.tenantId, input\.key\)/);
});

test("request context never accepts tenant authority from client headers or token claims", () => {
  const context = source("server/_core/context.ts");
  const membership = source("server/_core/tenantMembership.ts");
  assert.match(context, /attachTenantMembership\(user\)/);
  assert.doesNotMatch(context, /x-tenant-id/i);
  assert.match(membership, /FROM tenant_memberships/);
  assert.match(membership, /status = 'active'/);
  assert.match(membership, /result\.rows\.length !== 1/);
  assert.match(membership, /stripUnverifiedTenantAuthorization/);
  assert.match(membership, /if \(!db\) return unscopedUser/);
  assert.match(membership, /result\.rows\.length !== 1\) return unscopedUser/);
  assert.match(membership, /if \(!tenantId\) return unscopedUser/);
  assert.doesNotMatch(membership, /return user;/);
});

test("core operational data paths remain tenant-predicated", () => {
  const hr = source("server/routers/hr.ts");
  assert.match(hr, /FROM employees\s+WHERE tenant_id = \$\{tenantId\}/);
  assert.match(hr, /UPDATE leave_requests[\s\S]*tenant_id = \$\{tenantId\}/);
  assert.match(hr, /JOIN employees e ON e\.id = l\.employee_id AND e\.tenant_id = l\.tenant_id/);

  const vehicles = source("server/routers/vehicles.ts");
  assert.match(vehicles, /eq\(vehicles\.tenantId, tenantId\)/);
  assert.match(vehicles, /\.values\(\{ \.\.\.input, tenantId \}\)/);
});

test("Express RBAC resolves current membership before granting token permissions", () => {
  const rbac = source("server/auth/rbac.ts");
  const router = source("server/auth/router.ts");
  const membership = source("server/_core/tenantMembership.ts");
  const role = source("server/auth/tenantAdminRole.ts");

  assert.match(rbac, /resolveCurrentTenantPermissions/);
  assert.match(rbac, /resolveActiveTenantAuthorization/);
  assert.match(rbac, /resolveTenantAuthorizationRole/);
  assert.equal(
    (rbac.match(/resolveCurrentTenantPermissions\(payload\)/g) || []).length,
    3,
  );
  assert.match(
    rbac,
    /checkRouteAccess[\s\S]*resolveCurrentTenantPermissions/,
  );
  assert.match(membership, /INNER JOIN users u ON u\.openid = tm\.user_open_id/);
  assert.match(membership, /result\.rows\.length !== 1/);
  assert.match(membership, /tenantId !== normalizedTenantId/);
  assert.match(
    role,
    /globalRole === "admin" && isTenantAdminRole\(normalized\)/,
  );
  assert.equal(
    (
      router.match(
        /resolveCurrentTenantPermissions\((?:\{|payload)/g,
      ) || []
    ).length,
    3,
  );
  assert.doesNotMatch(
    router,
    /getUserPermissions\(\s*(?:payload\.role|user\.role)/,
  );
});

test("canonical cookie authentication rejects non-active stored accounts before tenant attachment", () => {
  const sdk = source("server/_core/sdk.ts");
  const context = source("server/_core/context.ts");
  const accountStatus = source("server/auth/accountStatus.ts");
  const start = sdk.indexOf("async authenticateRequest");
  const end = sdk.indexOf("\n  }\n}", start);
  assert.ok(start > 0 && end > start);
  const boundary = sdk.slice(start, end);
  const activeGate = boundary.indexOf("isActiveAccountStatus(user.status)");
  const lastSignedInWrite = boundary.lastIndexOf("await db.upsertUser");

  assert.match(sdk, /import \{ isActiveAccountStatus \} from "\.\.\/auth\/accountStatus"/);
  assert.ok(activeGate > 0);
  assert.ok(lastSignedInWrite > activeGate);
  assert.match(boundary, /throw ForbiddenError\("Account disabled"\)/);
  assert.match(accountStatus, /return status === "active"/);
  assert.match(context, /user = await attachTenantMembership\(user\)/);
});


