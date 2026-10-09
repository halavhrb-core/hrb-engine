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
      limit: z.number().int().min(1).max(200).default(100),
    }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const search = input.search;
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
          (storage_key IS NOT NULL) AS has_storage,
          (sha256_hash IS NOT NULL OR file_hash IS NOT NULL) AS has_verified_hash
        FROM documents
        WHERE tenant_id=${tenantId}
          AND (${input.docType ?? null}::text IS NULL OR doc_type=${input.docType ?? null})
          AND (${search}='' OR COALESCE(title,'') ILIKE ${'%' + search + '%'} OR doc_type ILIKE ${'%' + search + '%'} OR COALESCE(entity_type,'') ILIKE ${'%' + search + '%'})
        ORDER BY created_at DESC, id DESC
        LIMIT ${input.limit}
      `);
    }),
});
