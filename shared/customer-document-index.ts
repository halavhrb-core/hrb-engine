export const documentViews = ["archive", "quotation", "contract", "complaint"] as const;
export type DocumentView = typeof documentViews[number];
export const documentsPerPage = 25;

export function canReadDocumentIndex(
  view: DocumentView, enabled: readonly string[], permissions: readonly string[],
) {
  const allowed = (name: string) => enabled.includes(name) && permissions.includes(name);
  return documentViews.includes(view) && allowed("documents") && (view === "archive" || allowed("crm"));
}

// The query projects metadata only. Do not expose a storage key or a raw digest,
// and never infer a verified file or a signed contract from a database pointer.
export function readDocumentRow(row: Record<string, unknown>, view: DocumentView) {
  const { id, title, doc_type, customer_name, mime_type, size_bytes, has_pointer, has_hash, created_at } = row;
  const nullableText = (v: unknown): v is string | null => v === null || typeof v === "string";
  if (typeof id !== "string" || !/^[1-9]\d*$/.test(id)
    || !nullableText(title) || !nullableText(mime_type)
    || typeof doc_type !== "string" || !doc_type.trim()
    || !nullableText(customer_name)
    || (view === "archive" ? customer_name !== null : !customer_name)
    || (size_bytes !== null && (typeof size_bytes !== "string" || !/^\d+$/.test(size_bytes)))
    || typeof has_pointer !== "boolean" || typeof has_hash !== "boolean"
    || (!(created_at instanceof Date) && typeof created_at !== "string")) {
    throw new Error("INVALID_DOCUMENT_METADATA");
  }
  const created = new Date(created_at);
  if (!Number.isFinite(created.getTime())) throw new Error("INVALID_DOCUMENT_TIME");
  return {
    id, title, docType: doc_type, customerName: customer_name,
    mimeType: mime_type, sizeBytes: size_bytes, hasPointer: has_pointer,
    hasHash: has_hash, createdAt: created.toISOString(),
  };
}
