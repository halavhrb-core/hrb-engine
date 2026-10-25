export type SmartCaptureMultipartStorageKeyInput = {
  tenantId: string;
  captureSessionId: string;
  zoneId: string;
  taskKey: string;
  uploadSessionId: string;
  extension: "jpg" | "png" | "webp";
};

/**
 * Every multipart upload session receives a unique object key. Reusing a
 * task-stable key would allow a same-size prior object to satisfy a later
 * finalization verification before the new multipart upload was committed.
 */
export function buildSmartCaptureMultipartStorageKey(
  input: SmartCaptureMultipartStorageKeyInput,
): string {
  return (
    `tenants/${input.tenantId}/smart-capture/${input.captureSessionId}` +
    `/zones/${input.zoneId}/${input.taskKey}/${input.uploadSessionId}.${input.extension}`
  );
}
