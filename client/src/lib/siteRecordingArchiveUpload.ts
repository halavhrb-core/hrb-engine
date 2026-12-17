type PrepareInput = {
  linkId: string;
  contentType: string;
  contentLength: number;
  durationSeconds: number;
  retentionDays: number;
};

type PreparedUpload = {
  recordingId: string;
  uploadUrl: string;
  requiredHeaders: Record<string, string>;
};

type UploadResponse = {
  ok: boolean;
  status: number;
};

export async function uploadSiteRecordingArchive(input: {
  blob: Blob;
  linkId: string;
  contentType: string;
  durationSeconds: number;
  retentionDays: number;
  prepare: (value: PrepareInput) => Promise<PreparedUpload>;
  finalize: (value: { recordingId: string }) => Promise<unknown>;
  upload?: (
    url: string,
    init: {
      method: "PUT";
      headers: Record<string, string>;
      body: Blob;
    }
  ) => Promise<UploadResponse>;
}) {
  const prepared = await input.prepare({
    linkId: input.linkId,
    contentType: input.contentType,
    contentLength: input.blob.size,
    durationSeconds: input.durationSeconds,
    retentionDays: input.retentionDays,
  });
  const uploaded = await (input.upload ?? fetch)(prepared.uploadUrl, {
    method: "PUT",
    headers: prepared.requiredHeaders,
    body: input.blob,
  });
  if (!uploaded.ok) throw new Error(`UPLOAD_HTTP_${uploaded.status}`);
  const finalized = await input.finalize({
    recordingId: prepared.recordingId,
  });
  return {
    recordingId: prepared.recordingId,
    finalized,
  };
}
