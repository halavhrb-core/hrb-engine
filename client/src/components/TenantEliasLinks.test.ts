import { describe, expect, it, vi } from "vitest";
import { tenantDestinations } from "./TenantEliasLinks";
vi.mock("@/lib/trpc", () => ({ trpc: {} }));
const available = { enabledModules: ["dashboard","integrations"], permissions: ["dashboard","integrations"], isPlatformOwner: false } as const;
const paths = (request: string, ctx: Parameters<typeof tenantDestinations>[1] = available) =>
  tenantDestinations(request,ctx).map(x => x.path);

describe("customer Elias links", () => {
  it("selects only fixed setup targets, even with a user-provided URL", () => {
    expect(paths("أربط n٨n ومايكروسوفت https://example.invalid")).toEqual(["/integrations?connector=n8n","/integrations?connector=microsoft"]);
    expect(paths("اربط واتساب وسلة")).toEqual(["/integrations?connector=whatsapp","/integrations?connector=salla"]);
  });
  it("keeps personal access and the owner console out of a tenant session", () => {
    expect(paths("ربط جمني وn8n")).toEqual(["/integrations?connector=n8n","/support"]);
    expect(paths("اربط جيميل")).toEqual(["/support"]);
    expect(paths("اربط جيميل",{...available,isPlatformOwner:true})).toEqual([]);
    expect(paths("اربط نون",{...available,isPlatformOwner:undefined})).toEqual([]);
  });
  it("requires a visible module and its permission", () => {
    expect(paths("ربط n8n",{...available,permissions:["dashboard"]})).toEqual(["/support"]);
    expect(paths("ربط n8n",{...available,enabledModules:["dashboard"]})).toEqual(["/support"]);
    expect(paths("ما وضع المخزون؟")).toEqual([]);
  });
});
