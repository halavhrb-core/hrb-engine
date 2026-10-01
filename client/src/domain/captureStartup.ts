export type CreatedCapture = { sessionId: string; plan: { key: string }[] };
export async function beginCapture(
  file: Pick<File, "type" | "size">,
  create: () => Promise<CreatedCapture>,
  upload: (slotKey: string, sessionId: string) => Promise<void>,
) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error("SMART_CAPTURE_INVALID_FILE");
  }
  const created = await create();
  const first = created.plan[0];
  if (!first || !created.sessionId) throw new Error("SMART_CAPTURE_INVALID_PLAN");
  await upload(first.key, created.sessionId);
  return created.sessionId;
}
