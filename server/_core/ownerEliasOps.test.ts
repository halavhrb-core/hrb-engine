import { createHash, generateKeyPairSync, randomUUID, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ownerExecutionBridgeRouter } from "../routers/ownerExecutionBridge";
import { eliasOpsConfigured, runEliasOps } from "./ownerEliasOps";

const mocks = vi.hoisted(() => ({ audit: vi.fn(), execute: vi.fn() }));
vi.mock("../auth/auditRecorder", () => ({ recordAuditEvent: mocks.audit }));
vi.mock("../db", () => ({ getDb: async () => ({ execute: mocks.execute }) }));

const endpoint = "https://hrb-smart-business-house.app.n8n.cloud/webhook/madar-owner-ops-v1-" + "a".repeat(32);
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const key = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
const owner = { id: 72, role: "admin", tenantId: "platform", status: "active" };
const headers = { origin: "https://hrb.it.com", "content-type": "application/json" };
const check = { action: "check", confirmed: true } as const;
const remote = vi.fn<typeof fetch>();
const caller = (user = owner, reqHeaders = headers) =>
  ownerExecutionBridgeRouter.createCaller({ user, req: { headers: reqHeaders } } as Parameters<typeof ownerExecutionBridgeRouter.createCaller>[0]);
function envelope(init?: RequestInit) {
  const body = JSON.parse(String(init?.body));
  return { ...body, message: JSON.parse(body.signed) };
}
function result(init?: RequestInit) {
  const { message } = envelope(init);
  return {
    bridge: "HRB_OWNER_OPS_V1", nonce: message.nonce, action: message.action,
    jobId: "128", release: "VERIFIED_LIVE", guestDenied: true,
    loginPage: true, ownerPage: true, officeSha: "a".repeat(40),
    ...(message.action === "maintenance"
      ? { ticket: 42, maintenanceId: "235", maintenanceState: "CHECKED" }
      : { ticket: null, maintenanceId: null, maintenanceState: null }),
  };
}
beforeEach(() => {
  vi.stubEnv("PLATFORM_OWNER_USER_IDS", String(owner.id));
  vi.stubEnv("HRB_OWNER_ELIAS_OPS_ENABLED", "true");
  vi.stubEnv("HRB_OWNER_ELIAS_OPS_URL", endpoint);
  vi.stubEnv("HRB_OWNER_CHAT_SIGNING_KEY", key);
  vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", undefined);
  vi.stubEnv("HRB_OWNER_EXECUTION_N8N_URL", undefined);
  vi.stubGlobal("fetch", remote);
  remote.mockImplementation(async (_, init) => Response.json(result(init)));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("ownerExecution.runElias", () => {
  it("configuration is local, independent from the generic execution provider", async () => {
    const { capabilities } = await caller().capabilities();
    expect(capabilities.find(c => c.provider === "EliasOps")?.status).toBe("CONNECTED");
    expect(capabilities.find(c => c.provider === "n8n")?.status).toBe("AUTH_REQUIRED");
    expect(remote).not.toHaveBeenCalled();
    vi.stubEnv("HRB_OWNER_ELIAS_OPS_ENABLED", "false");
    expect(eliasOpsConfigured()).toBe(false);
    await expect(caller().runElias(check)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(remote).not.toHaveBeenCalled();
  });

  it.each([
    ["HRB_OWNER_ELIAS_OPS_URL", endpoint + "?destination=foo"],
    ["HRB_OWNER_ELIAS_OPS_URL", endpoint.replace("https:", "http:")],
    ["HRB_OWNER_ELIAS_OPS_URL", endpoint.replace("owner-ops-v1", "owner-chat-v2")],
    ["HRB_OWNER_ELIAS_OPS_URL", endpoint.replace(".cloud/", ".cloud.invalid/")],
    ["HRB_OWNER_CHAT_SIGNING_KEY", "invalid"],
    ["HRB_OWNER_CHAT_SIGNING_KEY", generateKeyPairSync("x25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64")],
  ])("rejects invalid %s", async (name, value) => {
    vi.stubEnv(name, value);
    expect(eliasOpsConfigured()).toBe(false);
    await expect(runEliasOps("check")).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(remote).not.toHaveBeenCalled();
  });

  it("denies non-owners, subscriber scope, inactive users, cron and foreign origins", async () => {
    for (const change of [{ id: 70 }, { role: "user" }, { status: "blocked" }, { tenantId: "subscriber" }, { isCron: true }]) {
      await expect(caller({ ...owner, ...change }).runElias(check)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    for (const change of [{ origin: "" }, { origin: "https://office.hrb.it.com" }, { authorization: "Bearer fake" }, { "content-type": "text/plain" }]) {
      await expect(caller(owner, { ...headers, ...change }).runElias(check)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(remote).not.toHaveBeenCalled();
  });

  it("rejects unchecked writes, text and arbitrary commands before sending", async () => {
    for (const bad of [{ action: "maintenance" }, { action: "maintenance", confirmed: false },
      { ...check, task: "custom" }, { ...check, action: "deploy" }, { ...check, url: endpoint }]) {
      await expect(caller().runElias(bad as typeof check)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(remote).not.toHaveBeenCalled();
  });

  it.each(["check", "maintenance"] as const)("signs only the approved %s action, verifies the response and audits minimal evidence", async action => {
    const evidence = await caller().runElias({ action, confirmed: true });
    expect(remote).toHaveBeenCalledTimes(1);
    const [url, init] = remote.mock.calls[0];
    expect(url).toBe(endpoint);
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    const { signed, signature, message } = envelope(init);
    expect(verify(null, Buffer.from(signed), publicKey, Buffer.from(signature, "base64url"))).toBe(true);
    expect(message).toEqual({ purpose: "hrb.it.com/owner/ops/1", action, at: expect.any(Number), nonce: expect.stringMatching(/^[a-f0-9]{32}$/) });
    expect({ ...evidence, nonce: message.nonce }).toEqual(result(init));
    expect(evidence).not.toHaveProperty("nonce");
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "elias_ops_receipt", tenantId: "platform" }));
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain(message.nonce);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("reads connection evidence without granting a role, sending chat or writing maintenance", async () => {
    const connections = { google: true, microsoft: true, email: false, phone: null,
      probe: "472", service: false, update: false, buildList: false, previous: "393" };
    remote.mockImplementationOnce(async (_, init) => Response.json({ ...result(init), connections }));
    const response = await caller().runElias({ action: "connections", confirmed: true });
    expect(response).toMatchObject({ action: "connections", connections, ticket: null, maintenanceId: null });
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(remote).toHaveBeenCalledTimes(1);
    const { message } = envelope(remote.mock.calls[0][1]);
    expect(Object.keys(message).sort()).toEqual(["action", "at", "nonce", "purpose"]);
    expect(message.action).toBe("connections");
    expect(message.purpose).toBe("hrb.it.com/owner/ops/2");
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("393");
  });
  it("reports repository access as evidence only and rejects arbitrary provider content", async () => {
    const links = { google: true, microsoft: true, email: false, phone: null,
      probe: "472", service: false, update: false, buildList: false, previous: "393" };
    for (const github of ["PUSH_VISIBLE", "READ_VISIBLE", "UNKNOWN", "admin", true, null, { push: true }]) {
      remote.mockImplementationOnce(async (_, init) => Response.json({ ...result(init), connections: { ...links, github } }));
      const op = runEliasOps("connections");
      if (["PUSH_VISIBLE", "READ_VISIBLE", "UNKNOWN"].includes(String(github))) {
        await expect(op).resolves.toMatchObject({ connections: { github } });
      } else {
        await expect(op).rejects.toMatchObject({ code: "BAD_GATEWAY" });
      }
    }
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("rejects inconsistent or cross-action link reports and unapproved inputs", async () => {
    const links = { google: true, microsoft: true, email: false, phone: false,
      probe: "474", service: false, update: false, buildList: false, previous: null };
    for (const change of [{ update: true }, { email: "true" }, { previous: 5 }, { previous: "x" },
      { probe: "0" }, { location: "https://invalid.local" }, { phone: undefined }]) {
      remote.mockImplementationOnce(async (_, init) => Response.json({ ...result(init), connections: { ...links, ...change } }));
      await expect(runEliasOps("connections")).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    }
    for (const change of [{ action: "check" }, { maintenanceId: "461" }, { ticket: 1 }, { connections: undefined }]) {
      remote.mockImplementationOnce(async (_, init) => Response.json({ ...result(init), connections: links, ...change }));
      await expect(runEliasOps("connections")).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    }
    await expect(caller().runElias({action:"connections", confirmed:false} as unknown as typeof check))
      .rejects.toMatchObject({code:"BAD_REQUEST"});
    expect(remote).toHaveBeenCalledTimes(11);
  });

  it("returns a partial report without converting a failed probe to success", async () => {
    remote.mockImplementationOnce(async (_, init) => Response.json({
      ...result(init), release: "DIFFERENT", officeSha: null, guestDenied: false, maintenanceState: "PARTIAL",
    }));
    await expect(caller().runElias({ action: "maintenance", confirmed: true })).resolves.toMatchObject({
      release: "DIFFERENT", officeSha: null, guestDenied: false, maintenanceState: "PARTIAL",
    });
  });

  it("refuses unbound, oversized, malformed or extraneous replies with no echoed provider text", async () => {
    for (const change of [{ nonce: "0".repeat(32) }, { bridge: "chat" }, { action: "maintenance" },
      { jobId: 18 }, { guestDenied: 1 }, { officeSha: "xyz" }, { release: "OK" },
      { ticket: 42 }, { ownerPage: undefined }, { field: "untrusted" }]) {
      remote.mockImplementationOnce(async (_, init) => Response.json({ ...result(init), ...change }));
      await expect(runEliasOps("check")).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    }
    for (const change of [{ ticket: 0 }, { ticket: null }, { ticket: 1.5 }, { maintenanceId: "" }, { maintenanceState: "DONE" }]) {
      remote.mockImplementationOnce(async (_, init) => Response.json({ ...result(init), ...change }));
      await expect(runEliasOps("maintenance")).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    }
    for (const invalid of [new Response("untrusted"), new Response("not json", { headers: { "content-type": "application/json" } }),
      Response.json({ content: "a".repeat(5000) }), new Response(null, { status: 204 }), Response.json({}, { status: 403 })]) {
      remote.mockResolvedValueOnce(invalid);
      await expect(runEliasOps("check")).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    }
  });

  it("does not repeat a write on timeout or while a write is in flight", async () => {
    let reject!: (e: Error) => void;
    remote.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const first = runEliasOps("maintenance");
    await expect(runEliasOps("maintenance")).rejects.toMatchObject({ code: "CONFLICT" });
    reject(new Error("private upstream error"));
    await expect(first).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    expect(remote).toHaveBeenCalledTimes(1);
  });
});

describe("legacy execution bridge guards", () => {
  const requestId = randomUUID();
  const member = { ...owner, tenantId: "test-org" };
  const row = {
    request_id: requestId, owner_user_id: owner.id, tenant_id: member.tenantId,
    operation_class: "READ_ONLY", task_text: "status", task_sha256: createHash("sha256").update("status").digest("hex"),
    status: "QUEUED", attempt_count: 0, max_attempts: 3, decision_id: null, independent_approval_at: null,
  };
  beforeEach(() => {
    vi.stubEnv("HRB_OWNER_EXECUTION_ENABLED", "true");
    vi.stubEnv("HRB_OWNER_EXECUTION_N8N_URL", "https://workflow.invalid/webhook");
    vi.stubEnv("HRB_OWNER_EXECUTION_N8N_TOKEN", "test-only");
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "true");
  });
  it("does not retry a blocked write or linked read with no independent approval", async () => {
    for (const change of [{ operation_class: "EXECUTION" }, { decision_id: randomUUID() }]) {
      mocks.execute.mockResolvedValueOnce({ rows: [{ ...row, ...change, status: "BLOCKED" }] });
      await expect(caller(member).retry({ requestId })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    }
    expect(remote).not.toHaveBeenCalled();
    expect(mocks.execute).toHaveBeenCalledTimes(2);
  });
  it("requires an atomic dispatch claim", async () => {
    mocks.execute.mockResolvedValueOnce({ rows: [row] }).mockResolvedValueOnce({ rows: [] });
    await expect(caller(member).dispatchReadOnly({ requestId })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(remote).not.toHaveBeenCalled();
  });
  it("accepts only explicit completion with a job ID, never arbitrary 2xx or provider fields", async () => {
    for (const [response, ok] of [
      [new Response("ok"), false], [Response.json({}), false],
      [Response.json({ status: "SUCCEEDED" }), false],
      [Response.json({ status: "QUEUED", job_id: "42" }), false],
      [Response.json({ status: "SUCCEEDED", request_id: randomUUID(), job_id: "42" }), false],
      [Response.json({ status: "SUCCEEDED", job_id: "42", raw: "private-upstream" }), true],
    ] as const) {
      mocks.execute.mockReset().mockResolvedValue({ rows: [row] });
      remote.mockResolvedValueOnce(response);
      await caller(member).dispatchReadOnly({ requestId });
      const update = JSON.stringify(mocks.execute.mock.calls[2]);
      expect(update).toContain(ok ? "SUCCEEDED" : "N8N_UNVERIFIED_RECEIPT");
      expect(update).not.toContain("private-upstream");
    }
  });
});
