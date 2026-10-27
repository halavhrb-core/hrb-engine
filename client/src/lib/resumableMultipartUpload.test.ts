import { describe, expect, it, vi } from "vitest";

import { uploadResumableMultipart } from "./resumableMultipartUpload";
import { fingerprintUploadFile } from "./uploadFileFingerprint";

class MemoryStore {
  private values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
}

function file(size: number, fill = 0) {
  const bytes = new Uint8Array(size).fill(fill);
  return {
    name: "capture.jpg",
    type: "image/jpeg",
    size,
    lastModified: 1234,
    slice(start = 0, end = size, type = "image/jpeg") {
      return new Blob([bytes.slice(start, end)], { type });
    },
  };
}

function state(uploadedParts: Array<{ partNumber: number; size: number }> = []) {
  return {
    uploadSessionId: "upload-1",
    storageKey: "tenants/t/smart-capture/s/z/task.jpg",
    declaredSizeBytes: 6,
    partSizeBytes: 5,
    totalParts: 2,
    uploadedParts,
    expiresAt: "2099-01-01T00:00:00.000Z",
    status: "UPLOADING",
  };
}

describe("uploadResumableMultipart", () => {
  it("uploads every missing part and removes the checkpoint after completion", async () => {
    const store = new MemoryStore();
    const presignPart = vi.fn(async (_id: string, partNumber: number) => ({
      uploadUrl: `https://storage.invalid/${partNumber}`,
      requiredHeaders: {},
      expectedSizeBytes: partNumber === 1 ? 5 : 1,
    }));
    const fetchPart = vi.fn(async () => ({ ok: true, status: 200 })) as any;
    const complete = vi.fn(async () => ({
      uploadSessionId: "upload-1",
      storageKey: "tenants/t/smart-capture/s/z/task.jpg",
      storedSizeBytes: 6,
      status: "COMPLETED",
    }));

    await expect(
      uploadResumableMultipart({
        file: file(6),
        checkpointKey: "k",
        begin: async () => state(),
        resume: async () => state(),
        presignPart,
        complete,
        fetchPart,
        checkpointStore: store,
      }),
    ).resolves.toMatchObject({ status: "COMPLETED" });

    expect(fetchPart).toHaveBeenCalledTimes(2);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(store.getItem("k")).toBeNull();
  });

  it("resumes the same server session and skips already stored parts", async () => {
    const store = new MemoryStore();
    store.setItem(
      "k",
      JSON.stringify({
        version: 2,
        fingerprint: await fingerprintUploadFile(file(6)),
        uploadSessionId: "upload-1",
      }),
    );
    const begin = vi.fn(async () => state());
    const fetchPart = vi.fn(async () => ({ ok: true, status: 200 })) as any;

    await uploadResumableMultipart({
      file: file(6),
      checkpointKey: "k",
      begin,
      resume: async () => state([{ partNumber: 1, size: 5 }]),
      presignPart: async () => ({
        uploadUrl: "https://storage.invalid/2",
        requiredHeaders: {},
        expectedSizeBytes: 1,
      }),
      complete: async () => ({
        uploadSessionId: "upload-1",
        storageKey: "tenants/t/smart-capture/s/z/task.jpg",
        storedSizeBytes: 6,
        status: "COMPLETED",
      }),
      fetchPart,
      checkpointStore: store,
    });

    expect(begin).not.toHaveBeenCalled();
    expect(fetchPart).toHaveBeenCalledTimes(1);
  });

  it("does not resume a checkpoint for different bytes with identical metadata", async () => {
    const store = new MemoryStore();
    store.setItem(
      "k",
      JSON.stringify({
        version: 2,
        fingerprint: await fingerprintUploadFile(file(6, 0)),
        uploadSessionId: "upload-1",
      }),
    );
    const begin = vi.fn(async () => state());
    const resume = vi.fn(async () => state([{ partNumber: 1, size: 5 }]));

    await uploadResumableMultipart({
      file: file(6, 1),
      checkpointKey: "k",
      begin,
      resume,
      presignPart: async (_id, partNumber) => ({
        uploadUrl: `https://storage.invalid/${partNumber}`,
        requiredHeaders: {},
        expectedSizeBytes: partNumber === 1 ? 5 : 1,
      }),
      complete: async () => ({
        uploadSessionId: "upload-1",
        storageKey: "tenants/t/smart-capture/s/z/task.jpg",
        storedSizeBytes: 6,
        status: "COMPLETED",
      }),
      fetchPart: vi.fn(async () => ({ ok: true, status: 200 })) as any,
      checkpointStore: store,
    });

    expect(resume).not.toHaveBeenCalled();
    expect(begin).toHaveBeenCalledTimes(1);
  });

  it("keeps the checkpoint when a permanent part rejection occurs", async () => {
    const store = new MemoryStore();
    await expect(
      uploadResumableMultipart({
        file: file(6),
        checkpointKey: "k",
        begin: async () => state(),
        resume: async () => state(),
        presignPart: async (_id, partNumber) => ({
          uploadUrl: "https://storage.invalid/fail",
          requiredHeaders: {},
          expectedSizeBytes: partNumber === 1 ? 5 : 1,
        }),
        complete: vi.fn(),
        fetchPart: vi.fn(async () => ({ ok: false, status: 403 })) as any,
        checkpointStore: store,
      }),
    ).rejects.toThrow("UPLOAD_HTTP_403");
    expect(store.getItem("k")).toContain("upload-1");
  });

  it("starts a new session only after a terminal resume response", async () => {
    const store = new MemoryStore();
    store.setItem(
      "k",
      JSON.stringify({
        version: 2,
        fingerprint: await fingerprintUploadFile(file(6)),
        uploadSessionId: "expired",
      }),
    );
    const begin = vi.fn(async () => state());
    await uploadResumableMultipart({
      file: file(6),
      checkpointKey: "k",
      begin,
      resume: async () => {
        throw new Error("SMART_CAPTURE_UPLOAD_SESSION_EXPIRED");
      },
      presignPart: async (_id, partNumber) => ({
        uploadUrl: "https://storage.invalid/part",
        requiredHeaders: {},
        expectedSizeBytes: partNumber === 1 ? 5 : 1,
      }),
      complete: async () => ({
        uploadSessionId: "upload-1",
        storageKey: "tenants/t/smart-capture/s/z/task.jpg",
        storedSizeBytes: 6,
        status: "COMPLETED",
      }),
      fetchPart: vi.fn(async () => ({ ok: true, status: 200 })) as any,
      checkpointStore: store,
    });
    expect(begin).toHaveBeenCalledTimes(1);
  });

  it("does not replace an active checkpoint on a transient resume failure", async () => {
    const store = new MemoryStore();
    store.setItem(
      "k",
      JSON.stringify({
        version: 2,
        fingerprint: await fingerprintUploadFile(file(6)),
        uploadSessionId: "upload-1",
      }),
    );
    const begin = vi.fn(async () => state());
    await expect(
      uploadResumableMultipart({
        file: file(6),
        checkpointKey: "k",
        begin,
        resume: async () => {
          throw new Error("network down");
        },
        presignPart: vi.fn(),
        complete: vi.fn(),
        checkpointStore: store,
      }),
    ).rejects.toThrow("network down");
    expect(begin).not.toHaveBeenCalled();
    expect(store.getItem("k")).toContain("upload-1");
  });

  it("accepts a server-recovered completed session without uploading again", async () => {
    const store = new MemoryStore();
    store.setItem(
      "k",
      JSON.stringify({
        version: 2,
        fingerprint: await fingerprintUploadFile(file(6)),
        uploadSessionId: "upload-1",
      }),
    );
    const presignPart = vi.fn();
    const complete = vi.fn();
    const fetchPart = vi.fn();

    await expect(
      uploadResumableMultipart({
        file: file(6),
        checkpointKey: "k",
        begin: vi.fn(),
        resume: async () => ({ ...state(), status: "COMPLETED" }),
        presignPart,
        complete,
        fetchPart: fetchPart as any,
        checkpointStore: store,
      }),
    ).resolves.toMatchObject({
      uploadSessionId: "upload-1",
      storedSizeBytes: 6,
      status: "COMPLETED",
    });

    expect(presignPart).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
    expect(fetchPart).not.toHaveBeenCalled();
    expect(store.getItem("k")).toBeNull();
  });
});

