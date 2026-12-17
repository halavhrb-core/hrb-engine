import { describe, expect, it, vi } from "vitest";

import { uploadWithRetry } from "./resilientUpload";

const noWait = async () => {};

describe("uploadWithRetry", () => {
  it("retries a network interruption and then returns the successful response", async () => {
    const attempt = vi
      .fn<() => Promise<{ ok: boolean; status: number }>>()
      .mockRejectedValueOnce(new TypeError("network interrupted"))
      .mockResolvedValueOnce({ ok: true, status: 200 });

    await expect(
      uploadWithRetry(attempt, { wait: noWait }),
    ).resolves.toEqual({ ok: true, status: 200 });
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("retries a transient storage response", async () => {
    const attempt = vi
      .fn<() => Promise<{ ok: boolean; status: number }>>()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200 });

    await expect(
      uploadWithRetry(attempt, { wait: noWait }),
    ).resolves.toEqual({ ok: true, status: 200 });
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("does not retry a permanent client rejection", async () => {
    const attempt = vi
      .fn<() => Promise<{ ok: boolean; status: number }>>()
      .mockResolvedValue({ ok: false, status: 403 });

    await expect(
      uploadWithRetry(attempt, { wait: noWait }),
    ).rejects.toThrow("UPLOAD_HTTP_403");
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("caps network retries at three attempts", async () => {
    const attempt = vi
      .fn<() => Promise<{ ok: boolean; status: number }>>()
      .mockRejectedValue(new TypeError("offline"));

    await expect(
      uploadWithRetry(attempt, { wait: noWait }),
    ).rejects.toThrow("offline");
    expect(attempt).toHaveBeenCalledTimes(3);
  });
});
