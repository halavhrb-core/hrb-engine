import { describe, expect, it } from "vitest";
import { socialProbeTarget, socialProofMatches } from "./socialCredentialProbe";
import {
  beginConnectionSchema, credentialSchema, getSetupSchema, setupSchema,
  type ConnectionCredentials,
} from "../../shared/connection-setup";
import { pathSelectionSchema } from "../../shared/integration-fabric";
import { getIntegrationCatalogEntry } from "../../shared/integration-catalog";
import { probeCustomerCredential } from "./customerCredentialProbe";

describe("X connection setup", () => {
  const selection = {
    serviceId: "communications", path: "LINK_EXISTING", providerIntegrationId: "x",
    expectedRevision: 0, idempotencyKey: "3fef45d0-f48e-41b3-9881-c8d168995095",
  };
  it("accepts the catalog ID for communications, handoff, lookup and saving", () => {
    const integrationId = getIntegrationCatalogEntry("x")?.id;
    expect(integrationId).toBe("x");
    expect(pathSelectionSchema.parse(selection).providerIntegrationId).toBe(integrationId);
    expect(beginConnectionSchema.parse({ integrationId: " x " }).integrationId).toBe(integrationId);
    expect(getSetupSchema.parse({ integrationId }).integrationId).toBe(integrationId);
    expect(setupSchema.parse({ integrationId, sourceAlias: "X account" }).integrationId).toBe(integrationId);
  });
  it("keeps provider selection restricted to the correct service", () => {
    expect(pathSelectionSchema.safeParse({ ...selection, serviceId: "accounting" }).success).toBe(false);
    expect(pathSelectionSchema.safeParse({ ...selection, path: "HRB_NATIVE" }).success).toBe(false);
  });
  it("retains length bounds, strict lookup and source alias validation", () => {
    for (const integrationId of ["", "X", "q", "a".repeat(65)]) {
      expect(beginConnectionSchema.safeParse({ integrationId }).success).toBe(false);
      expect(getSetupSchema.safeParse({ integrationId }).success).toBe(false);
      expect(setupSchema.safeParse({ integrationId, sourceAlias: "Account" }).success).toBe(false);
    }
    for (const integrationId of ["ab", "a".repeat(64)]) {
      expect(beginConnectionSchema.safeParse({ integrationId }).success).toBe(true);
      expect(getSetupSchema.safeParse({ integrationId }).success).toBe(true);
      expect(setupSchema.safeParse({ integrationId, sourceAlias: "Account" }).success).toBe(true);
    }
    expect(getSetupSchema.safeParse({ integrationId: "x", extra: true }).success).toBe(false);
    expect(setupSchema.safeParse({ integrationId: "x", sourceAlias: "a" }).success).toBe(false);
  });
});

const cases = [
  ["facebook", {id:"account01"}, "graph.facebook.com"],
  ["instagram", {instagram_business_account:{id:"account01"}}, "graph.facebook.com"],
  ["tiktok", {error:{code:"ok"},data:{user:{open_id:"account01"}}}, "open.tiktokapis.com"],
  ["snapchat", {request_status:"success",organizations:[{sub_request_status:"success",organization:{id:"account01"}}]}, "adsapi.snapchat.com"],
  ["linkedin", {sub:"account01"}, "api.linkedin.com"],
  ["youtube", {items:[{id:"account01"}]}, "youtube.googleapis.com"],
  ["x", {data:{id:"account01"}}, "api.x.com"],
] as const;
describe("social provider read-only identity proof", () => {
  for (const [integrationId, response, host] of cases) {
    const input: ConnectionCredentials = {integrationId, accessToken:"test-fixture-token-only",providerAccountId:"account01",graphVersion:"v25.0"};
    it(integrationId + " matches chosen identity on fixed host", async () => {
      expect(credentialSchema.safeParse(input).success).toBe(true);
      expect(new URL(socialProbeTarget(input)!).hostname).toBe(host);
      expect(socialProofMatches(input,response)).toBe(true);
      expect(socialProofMatches({...input,providerAccountId:"different"},response)).toBe(false);
      expect(socialProofMatches(input,{})).toBe(false);
      const probe = await probeCustomerCredential(input, async (url, init) => {
        expect(new URL(String(url)).hostname).toBe(host);
        expect(init?.method).toBe("GET");
        expect(init?.redirect).toBe("error");
        return Response.json(response);
      });
      expect(probe).toEqual({verified:true,code:"AUTH_VERIFIED_SYNC_UNTESTED"});
    });
  }
  it("refuses missing ID, invalid Meta version, and HTTP authorization failure", async () => {
    const input = {integrationId:"facebook", accessToken:"test-fixture-token-only",providerAccountId:"account01",graphVersion:"v25.0"} as const;
    expect(credentialSchema.safeParse({...input,providerAccountId:undefined}).success).toBe(false);
    expect(credentialSchema.safeParse({...input,graphVersion:"https://evil.invalid"}).success).toBe(false);
    expect(socialProbeTarget({...input,graphVersion:"https://evil.invalid"})).toBe(null);
    expect((await probeCustomerCredential(input,async()=>new Response(null,{status:403}))).verified).toBe(false);
  });
});
