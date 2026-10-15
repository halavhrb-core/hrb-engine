export interface UploadAttemptResponse {
  ok: boolean;
  status: number;
}

export interface UploadRetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  wait?: (delayMs: number) => Promise<void>;
}

const TRANSIENT_UPLOAD_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

function defaultWait(delayMs: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, delayMs));
}

export function isTransientUploadStatus(status: number): boolean {
  return TRANSIENT_UPLOAD_STATUSES.has(status);
}

/**
 * Retries a direct-to-storage upload without requesting a second object key.
 *
 * The caller closes over one presigned URL, so every attempt addresses the same
 * tenant-scoped object. This is application-level recovery for short uploads;
 * it deliberately does not claim byte-range resume or multipart semantics.
 */
export async function uploadWithRetry<T extends UploadAttemptResponse>(
  attempt: () => Promise<T>,
  options: UploadRetryOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 300;
  const wait = options.wait ?? defaultWait;

  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) {
    throw new Error("INVALID_UPLOAD_RETRY_ATTEMPTS");
  }

  let lastNetworkError: unknown;
  for (let attemptNo = 1; attemptNo <= maxAttempts; attemptNo += 1) {
    try {
      const response = await attempt();
      if (response.ok) return response;
      if (!isTransientUploadStatus(response.status) || attemptNo === maxAttempts) {
        throw new Error(`UPLOAD_HTTP_${response.status}`);
      }
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.startsWith("UPLOAD_HTTP_")
      ) {
        throw error;
      }
      lastNetworkError = error;
      if (attemptNo === maxAttempts) break;
    }

    await wait(baseDelayMs * 2 ** (attemptNo - 1));
  }

  throw lastNetworkError instanceof Error
    ? lastNetworkError
    : new Error("UPLOAD_NETWORK_FAILED");
}
