import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { resolveTenantId } from "./_helpers";

const documentsProcedure = admittedEnterpriseProcedure("documents", "documents");

async function rows(statement: ReturnType<typeof sql>) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
  const result = await db.execute(statement);
  return result.rows as Array<Record<string, unknown>>;
}

export const documentsRouter = router({
  list: documentsProcedure
    .input(z.object({
      search: z.string().trim().max(160).default(""),
      docType: z.string().trim().max(48).optional(),
      linkedTo: z.enum(["customer", "transaction"]).optional(),
      entityId: z.string().trim().min(1).max(128).optional(),
      offset: z.number().int().min(0).max(1000000).default(0),
      limit: z.number().int().min(1).max(200).default(100),
    }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const search = input.search;
      const scope = input.linkedTo ?? "";
      const entityId = input.entityId ?? "";
      return rows(sql`
        SELECT
          id,
          doc_type,
          title,
          mime_type,
          size_bytes,
          entity_type,
          entity_id,
          created_at,
          (NULLIF(TRIM(storage_key), '') IS NOT NULL) AS has_storage,
          (COALESCE(NULLIF(TRIM(sha256_hash), ''), NULLIF(TRIM(file_hash), '')) IS NOT NULL) AS has_verified_hash
        FROM documents
        WHERE tenant_id=${tenantId}
          AND (${input.docType ?? null}::text IS NULL OR doc_type=${input.docType ?? null})
          AND (${entityId}::text = '' OR entity_id::text = ${entityId})
          AND (
            ${scope}::text = ''
            OR (${scope}::text = 'customer' AND lower(entity_type::text) IN ('customer', 'client', 'customers', 'clients'))
            OR (${scope}::text = 'transaction' AND lower(entity_type::text) IN ('transaction', 'transactions', 'payment', 'invoice', 'receipt', 'expense', 'journal_entry', 'bank_transaction'))
          )
          AND (${search}::text = '' OR strpos(lower(concat_ws(' ', id, title, doc_type, entity_type, entity_id)), lower(${search}::text)) > 0)
        ORDER BY created_at DESC, id DESC
        LIMIT ${input.limit} OFFSET ${input.offset}
      `);
    }),
});
