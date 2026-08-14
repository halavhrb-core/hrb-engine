import { z } from "zod";
import { and, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

/**
 * Shared pagination contract for tenant-scoped list procedures.
 *
 * The list pages were already built for pagination — CustomersPage sends
 * { page, limit, search }, renders "صفحة {page} من {Math.ceil(data.total / 20)}"
 * and disables its next button at page * 20 >= data.total. The hardened routers
 * returned a bare array and ignored the inputs, so data.total was undefined,
 * Math.ceil(undefined / 20) rendered NaN, and data.data was undefined so no rows
 * were drawn. Every list screen in the platform was blank with a NaN page count.
 *
 * The client was written against a wider contract than the server implemented.
 * The correct reconciliation raises the server to the client's contract rather
 * than reducing the client, because total cannot be derived downstream: a page
 * holding 50 rows cannot tell whether the set is 50 or 5,000.
 */

export const listInput = z.object({
  page: z.number().int().min(1).default(1),
  // An upper bound on limit is a safety property, not a nicety. Without it a
  // single request can ask for the entire table and exhaust server memory.
  limit: z.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.string().trim().max(32).optional(),
});

export type ListInput = z.infer<typeof listInput>;

/**
 * Builds the tenant predicate plus optional search and status filters.
 *
 * Search uses ilike with a bound parameter. Interpolating the term into SQL text
 * is how the accounting router acquired an exploitable injection on a free-text
 * field; a search box is the most hostile input surface in any application, so it
 * gets the strictest treatment here.
 */
export function buildListFilters(opts: {
  tenantColumn: any;
  tenantId: string;
  searchColumns?: any[];
  statusColumn?: any;
  input: ListInput;
}): SQL {
  const { tenantColumn, tenantId, searchColumns, statusColumn, input } = opts;

  // The tenant predicate is first and unconditional. Every other filter narrows
  // within it; none can widen past it.
  const conditions: SQL[] = [eq(tenantColumn, tenantId)];

  if (input.search && searchColumns?.length) {
    const term = `%${input.search}%`;
    const clauses = searchColumns.map((c) => ilike(c, term));
    const combined = clauses.length === 1 ? clauses[0] : or(...clauses);
    if (combined) conditions.push(combined);
  }

  if (input.status && statusColumn) {
    conditions.push(eq(statusColumn, input.status));
  }

  return and(...conditions) as SQL;
}

export function pageOffset(input: ListInput): number {
  return (input.page - 1) * input.limit;
}

/**
 * Counts rows matching the same filters as the page being returned.
 *
 * The count is scoped by the identical predicate, tenant clause included. An
 * unscoped count would disclose the size of other organisations' data — a
 * disclosure by inference, which is no less a breach than reading the rows.
 */
export async function countRows(db: any, table: any, where: SQL): Promise<number> {
  const rows = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(where);
  return rows[0]?.n ?? 0;
}

/**
 * Fails closed when the database is unreachable.
 *
 * The hardened routers each carried `if (!db) return []`, which renders as "no
 * customers" or "no shipments" on screen. That tells the owner their records are
 * gone when the truth is that a connection is down — a fabricated emptiness
 * presented as fact, which is the same category of defect as the demo-mode
 * bypasses removed earlier in this session. Silence about a failure is a claim
 * about the data.
 */
export function requireDb<T>(db: T | null | undefined): T {
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "قاعدة البيانات غير متصلة حالياً — لم يتم تحميل السجلات",
    });
  }
  return db;
}
