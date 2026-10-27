import { uploadWithRetry } from "./resilientUpload";
import { fingerprintUploadFile } from "./uploadFileFingerprint";

export type ResumableUploadedPart = {
  partNumber: number;
  size: number;
  eTag?: string;
};

export type ResumableUploadState = {
  uploadSessionId: string;
  storageKey: string;
  declaredSizeBytes: number;
  partSizeBytes: number;
  totalParts: number;
  uploadedParts: ResumableUploadedPart[];
  expiresAt: string;
  status: string;
};

export type ResumableUploadFile = {
  name: string;
  type: string;
  size: number;
  lastModified: number;
  slice(start?: number, end?: number, contentType?: string): Blob;
};

export type UploadCheckpointStore = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

export type ResumableMultipartUploadOptions = {
  file: ResumableUploadFile;
  checkpointKey: string;
  begin: () => Promise<ResumableUploadState>;
  resume: (uploadSessionId: string) => Promise<ResumableUploadState>;
  presignPart: (
    uploadSessionId: string,
    partNumber: number,
  ) => Promise<{
    uploadUrl: string;
    requiredHeaders: Record<string, string>;
    expectedSizeBytes: number;
  }>;
  complete: (uploadSessionId: string) => Promise<{
    uploadSessionId: string;
    storageKey: string;
    storedSizeBytes: number | null;
    status: string;
  }>;
  fetchPart?: typeof fetch;
  checkpointStore?: UploadCheckpointStore;
  onProgress?: (progress: {
    uploadedBytes: number;
    totalBytes: number;
    completedParts: number;
    totalParts: number;
  }) => void;
};

type UploadCheckpoint = {
  version: 2;
  fingerprint: string;
  uploadSessionId: string;
};

function parseCheckpoint(
  raw: string | null,
  expectedFingerprint: string,
): UploadCheckpoint | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as UploadCheckpoint;
    if (
      parsed.version !== 2 ||
      parsed.fingerprint !== expectedFingerprint ||
      typeof parsed.uploadSessionId !== "string" ||
      parsed.uploadSessionId.length < 1
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isTerminalResumeError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return [
    "SMART_CAPTURE_UPLOAD_SESSION_NOT_FOUND",
    "SMART_CAPTURE_UPLOAD_SESSION_EXPIRED",
    "SMART_CAPTURE_UPLOAD_SESSION_ABORTED",
  ].some(code => message.includes(code));
}

export async function uploadResumableMultipart(
  options: ResumableMultipartUploadOptions,
) {
  const fetchPart = options.fetchPart ?? fetch;
  const checkpointStore =
    options.checkpointStore ?? window.localStorage;
  const fileFingerprint = await fingerprintUploadFile(options.file);
  const rawCheckpoint = checkpointStore.getItem(options.checkpointKey);
  const checkpoint = parseCheckpoint(rawCheckpoint, fileFingerprint);
  if (rawCheckpoint && !checkpoint) {
    checkpointStore.removeItem(options.checkpointKey);
  }

  let state: ResumableUploadState;
  if (checkpoint) {
    try {
      state = await options.resume(checkpoint.uploadSessionId);
    } catch (error) {
      if (!isTerminalResumeError(error)) throw error;
      checkpointStore.removeItem(options.checkpointKey);
      state = await options.begin();
    }
  } else {
    state = await options.begin();
  }

  if (state.status === "COMPLETED") {
    checkpointStore.removeItem(options.checkpointKey);
    return {
      uploadSessionId: state.uploadSessionId,
      storageKey: state.storageKey,
      storedSizeBytes: state.declaredSizeBytes,
      status: "COMPLETED",
    };
  }

  const saved: UploadCheckpoint = {
    version: 2,
    fingerprint: fileFingerprint,
    uploadSessionId: state.uploadSessionId,
  };
  checkpointStore.setItem(options.checkpointKey, JSON.stringify(saved));

  const completedParts = new Set(
    state.uploadedParts.map(part => part.partNumber),
  );
  let uploadedBytes = state.uploadedParts.reduce(
    (sum, part) => sum + part.size,
    0,
  );
  options.onProgress?.({
    uploadedBytes,
    totalBytes: options.file.size,
    completedParts: completedParts.size,
    totalParts: state.totalParts,
  });

  for (let partNumber = 1; partNumber <= state.totalParts; partNumber += 1) {
    if (completedParts.has(partNumber)) continue;
    const signed = await options.presignPart(
      state.uploadSessionId,
      partNumber,
    );
    const start = (partNumber - 1) * state.partSizeBytes;
    const end = Math.min(start + state.partSizeBytes, options.file.size);
    const body = options.file.slice(start, end, options.file.type);
    if (body.size !== signed.expectedSizeBytes) {
      throw new Error("SMART_CAPTURE_UPLOAD_LOCAL_PART_SIZE_MISMATCH");
    }

    await uploadWithRetry(
      () =>
        fetchPart(signed.uploadUrl, {
          method: "PUT",
          headers: signed.requiredHeaders,
          body,
        }),
      { maxAttempts: 3 },
    );
    completedParts.add(partNumber);
    uploadedBytes += body.size;
    options.onProgress?.({
      uploadedBytes,
      totalBytes: options.file.size,
      completedParts: completedParts.size,
      totalParts: state.totalParts,
    });
  }

  const completed = await options.complete(state.uploadSessionId);
  checkpointStore.removeItem(options.checkpointKey);
  return completed;
}

