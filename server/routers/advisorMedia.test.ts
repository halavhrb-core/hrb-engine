import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { storagePresignRouter, requireTenantStorageKey } from "./storagePresign";
import { mediaLabel, privateReferences, readPrivateMedia, transferTenantMedia } from "../../client/src/components/tenantMediaTransfer";
import { maxAdvisorBytes, advisorRef } from "../../shared/advisorMedia";
import { createPresignedUpload } from "../storage";

const admission = vi.hoisted(() => vi.fn());
const access = vi.hoisted(() => vi.fn());
vi.mock("../_core/legalDataAdmission", () => ({ assertLegalDataAdmission: admission, LEGAL_DATA_GATE_NAME_AR: "gate" }));
vi.mock("../auth/enterpriseAccess", () => ({ assertEnterpriseAccess: access }));
vi.mock("../_core/errorHandler", () => ({ generateCorrelationId: () => "test" }));

const user = { tenantId: "tenant-demo", id: 1234, role: "user", status: "active" };
const caller = (session: typeof user | null = user) => storagePresignRouter.createCaller({ user: session } as never);
const body = "synthetic bytes";
const meta = { contentType: "video/mp4" as const, contentLength: body.length, checksum: createHash("sha256").update(body).digest("base64") };
const receipt = { ContentLength: body.length, ContentType: meta.contentType, ChecksumSHA256: meta.checksum };
const clientFile = () => new File([body], "PRIVATE-client-name.mp4", { type: meta.contentType });
let seen: HeadObjectCommand[] = [];
let head: Record<string, unknown>;
beforeEach(() => {
  vi.stubEnv("HRB_S3_ENDPOINT", "https://private.example.invalid");
  vi.stubEnv("HRB_S3_PUBLIC_BASE_URL", "");
  vi.stubEnv("HRB_S3_BUCKET", "media-test");
  vi.stubEnv("HRB_S3_ACCESS_KEY_ID", "synthetic");
  vi.stubEnv("HRB_S3_SECRET_ACCESS_KEY", "synthetic-not-a-secret");
  vi.stubEnv("HRB_S3_REGION", "test");
  vi.stubEnv("PLATFORM_OWNER_USER_IDS", "");
  vi.stubEnv("PLATFORM_SUPPORT_USER_IDS", "");
  admission.mockReset().mockResolvedValue(undefined);
  access.mockReset().mockImplementation(async member => ({ tenantId: member.tenantId }));
  seen = [];
  head = { ...receipt };
  vi.spyOn(S3Client.prototype, "send").mockImplementation((async (command: HeadObjectCommand) => {
    if (!(command instanceof HeadObjectCommand)) throw new Error("Unexpected storage request");
    seen.push(command);
    return head;
  }) as never);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("private advisor media", () => {
  it("runs an explicit direct upload with locally signed headers; the draft gets only the opaque receipt", async () => {
    const api = caller();
    const reference = await transferTenantMedia(clientFile(), {
      prepare: api.prepareAdvisorMedia, confirm: api.confirmAdvisorMedia,
    }, new AbortController().signal);
    expect(reference).toMatch(advisorRef);
    expect(fetch).toHaveBeenCalledOnce();
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).not.toContain("PRIVATE-client-name");
    const signed = new URL(String(url)).searchParams.get("X-Amz-SignedHeaders");
    expect(signed).toBe("content-disposition;content-length;content-type;host;if-none-match;x-amz-checksum-sha256");
    expect(options).toMatchObject({ method: "PUT", credentials: "omit", redirect: "error",
      headers: { "If-None-Match": "*", "x-amz-checksum-sha256": meta.checksum, "Content-Disposition": "attachment" } });
    expect(seen[0].input).toMatchObject({ Key: "tenants/tenant-demo/advisor-media/1234/" + reference, ChecksumMode: "ENABLED" });
    expect(admission).toHaveBeenCalledTimes(2);
    expect(access).toHaveBeenCalledWith(user, "dashboard", "dashboard");
  });
  it("prevents unauthorized sessions, platform identities, suspended and non-admitted members from signing", async () => {
    for (const session of [null, { ...user, tenantId: "platform" }, { ...user, status: "suspended" }])
      await expect(caller(session).prepareAdvisorMedia(meta)).rejects.toThrow();
    vi.stubEnv("PLATFORM_SUPPORT_USER_IDS", "1234");
    await expect(caller().prepareAdvisorMedia(meta)).rejects.toThrow();
    vi.stubEnv("PLATFORM_SUPPORT_USER_IDS", "");
    admission.mockRejectedValueOnce(new Error("gate closed"));
    await expect(caller().prepareAdvisorMedia(meta)).rejects.toThrow();
    access.mockRejectedValueOnce(new Error("module denied"));
    await expect(caller().prepareAdvisorMedia(meta)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects public stores, unconfigured storage and unexpected metadata", async () => {
    const api = caller();
    for (const patch of [{ contentType: "text/html" }, { key: "test" }, { fileName: "test" },
      { contentLength: maxAdvisorBytes + 1 }, { contentLength: 0 }, { checksum: "bad" }])
      await expect(api.prepareAdvisorMedia({ ...meta, ...patch } as typeof meta)).rejects.toThrow();
    vi.stubEnv("HRB_S3_PUBLIC_BASE_URL", "https://public.example.invalid");
    await expect(api.prepareAdvisorMedia(meta)).rejects.toThrow("PRIVATE_STORAGE_UNAVAILABLE");
    vi.stubEnv("HRB_S3_PUBLIC_BASE_URL", "");
    vi.stubEnv("HRB_S3_ENDPOINT", "");
    await expect(api.prepareAdvisorMedia(meta)).rejects.toThrow("PRIVATE_STORAGE_UNAVAILABLE");
  });
  it("rejects even one byte of drift, missing type, missing length or wrong checksum", async () => {
    const api = caller();
    const { ref } = await api.prepareAdvisorMedia(meta);
    for (const patch of [{ ContentLength: body.length + 1 }, { ContentLength: undefined },
      { ContentType: undefined }, { ContentType: "image/png" }, { ChecksumSHA256: undefined }, { ChecksumSHA256: "bad" }]) {
      head = { ...receipt, ...patch };
      await expect(api.confirmAdvisorMedia({ ...meta, ref })).rejects.toThrow("MEDIA_NOT_VERIFIED");
    }
  });
  it("scopes reads to the authenticated uploader, never a client-supplied key or a generic tenant download", async () => {
    const { ref } = await caller().prepareAdvisorMedia(meta);
    expect(() => requireTenantStorageKey(user.tenantId, "tenants/tenant-demo/advisor-media/1234/" + ref)).toThrow();
    await expect(caller().readAdvisorMedia({ ref: "../" + ref })).rejects.toThrow();
    const other = caller({ ...user, tenantId: "another", id: 4567 });
    head = {};
    await expect(other.readAdvisorMedia({ ref })).rejects.toThrow("MEDIA_UNAVAILABLE");
    expect(seen[0].input.Key).toBe("tenants/another/advisor-media/4567/" + ref);
    head = { ...receipt };
    const own = await caller().readAdvisorMedia({ ref });
    expect(new URL(own.downloadUrl).pathname).toContain("/tenants/tenant-demo/advisor-media/1234/");
  });
  it("does not confirm a failed upload or start an aborted one", async () => {
    const api = caller();
    const gateway = { prepare: api.prepareAdvisorMedia, confirm: vi.fn(api.confirmAdvisorMedia) };
    await expect(transferTenantMedia(clientFile(), gateway, AbortSignal.abort())).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(transferTenantMedia(clientFile(), gateway, new AbortController().signal)).rejects.toThrow("PUT_FAILED");
    expect(gateway.confirm).not.toHaveBeenCalled();
  });
  it("recognizes lone or copied references locally and leaves ordinary questions alone", () => {
    const ref = "a".repeat(32) + "_" + "b".repeat(8);
    const label = mediaLabel(ref);
    expect(privateReferences(ref)).toEqual({ refs: [ref], onlyReferences: true });
    expect(privateReferences(label + "\n" + label)).toEqual({ refs: [ref], onlyReferences: true });
    expect(privateReferences(label + "\nراجع الفاتورة")).toEqual({ refs: [ref], onlyReferences: false });
    expect(privateReferences("https://invalid.example/" + ref).refs).toEqual([]);
  });
  it("uses an authenticated download grant and returns a local file without its signed URL", async () => {
    const api = caller();
    const { ref } = await api.prepareAdvisorMedia(meta);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(body, { headers: { "content-type": meta.contentType } }));
    const file = await readPrivateMedia(ref, api.readAdvisorMedia, new AbortController().signal);
    expect(file.name).toBe("madar-media.mp4");
    expect(await file.text()).toBe(body);
    expect(fetch).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({
      credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
    }));
  });
  it("rejects missing admission, altered downloads and malformed references", async () => {
    const api = caller();
    const { ref } = await api.prepareAdvisorMedia(meta);
    const open = (value: string) => readPrivateMedia(value, api.readAdvisorMedia, new AbortController().signal);
    await expect(open("not-a-ref")).rejects.toThrow();
    admission.mockRejectedValueOnce(new Error("gate closed"));
    await expect(open(ref)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(body, { headers: { "content-type": "text/html" } }));
    await expect(open(ref)).rejects.toThrow("INVALID_DOWNLOAD");
    vi.mocked(fetch).mockResolvedValueOnce(new Response("short", { headers: { "content-type": meta.contentType } }));
    await expect(open(ref)).rejects.toThrow("INCOMPLETE_DOWNLOAD");
  });
  it("leaves preexisting media signing callers unchanged", async () => {
    const result = await createPresignedUpload({ key: "tenants/demo/files/photo", contentType: "image/png", contentLength: 10 });
    expect(result.requiredHeaders).toEqual({ "Content-Type": "image/png", "Content-Length": "10" });
    expect(result.expiresInSeconds).toBe(900);
  });
});
