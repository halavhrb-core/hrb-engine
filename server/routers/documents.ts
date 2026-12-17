import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  canReadDocumentIndex, documentsPerPage, documentViews, readDocumentRow,
} from "../../shared/customer-document-index";
import { resolveTenantId } from "./_helpers";

const documentsProcedure = admittedEnterpriseProcedure("documents", "documents");

async function rows(statement: ReturnType<typeof sql>) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
  const result = await db.execute(statement);
  return result.rows as Array<Record<string, unknown>>;
}

export const documentsRouter = router({
  indexPage: documentsProcedure.input(z.object({
    scope: z.string().min(1).max(64),
    view: z.enum(documentViews),
    search: z.string().trim().max(160),
    page: z.number().int().min(1).max(1000000),
  }).strict()).query(async ({ ctx, input }) => {
    const { tenantId, enterpriseAccess } = ctx;
    if (tenantId !== input.scope || enterpriseAccess.tenantId !== tenantId
      || !canReadDocumentIndex(input.view, enterpriseAccess.enabledModules, enterpriseAccess.permissions)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية عرض هذا السجل." });
    }
    // Never infer a customer from a title, email or a tenant-independent id.
    const archive = input.view === "archive";
    const customer = archive ? sql`NULL::text` : sql`c.name`;
    const join = archive ? sql`` : sql`INNER JOIN customers c ON c.tenant_id=d.tenant_id
      AND c.id=d.entity_id AND lower(d.entity_type) IN ('customer','customers')`;
    const filters = {
      archive: sql`TRUE`,
      quotation: sql`lower(d.doc_type) IN ('quotation','customer_quotation','عرض سعر')`,
      contract: sql`lower(d.doc_type) IN ('contract','customer_contract','client_contract','عقد')`,
      complaint: sql`lower(d.doc_type) IN ('complaint','customer_complaint','شكوى')`,
    };
    const found = await rows(sql`
      SELECT d.id::text AS id, d.doc_type, d.title, d.mime_type, d.size_bytes::text AS size_bytes,
        d.created_at, ${customer} AS customer_name,
        (NULLIF(btrim(d.storage_key),'') IS NOT NULL) AS has_pointer,
        (COALESCE(NULLIF(btrim(d.sha256_hash),''),NULLIF(btrim(d.file_hash),'')) IS NOT NULL) AS has_hash
      FROM documents d ${join}
      WHERE d.tenant_id=${tenantId} AND ${filters[input.view]}
        AND (${input.search}='' OR strpos(lower(coalesce(d.title,'')),lower(${input.search}))>0
          OR strpos(lower(d.doc_type),lower(${input.search}))>0
          OR strpos(lower(coalesce(${customer},'')),lower(${input.search}))>0
          OR d.id::text=${input.search})
      ORDER BY d.created_at DESC, d.id DESC
      LIMIT ${documentsPerPage + 1} OFFSET ${(input.page - 1) * documentsPerPage}
    `);
    return {
      tenantId, view: input.view, page: input.page, search: input.search,
      items: found.slice(0, documentsPerPage).map(row => readDocumentRow(row, input.view)),
      hasMore: found.length > documentsPerPage,
    };
  }),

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
