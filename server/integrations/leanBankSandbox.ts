import { z } from "zod";

// https://docs.leantech.me/v2.0-KSA/docs/retrieve-bank-data
// A development preview of one approved account. Resolve the grant from the
// server after consent and successful data refresh. Never accept it from a form.
// No account registration, token minting, transfers, or ledger writes.
const tenant = z.string().regex(/^[a-zA-Z0-9_-]{1,96}$/).refine(id => !["platform","default","1"].includes(id));
const range = { start: z.iso.date(), end: z.iso.date() };
const grantSchema = z.strictObject({
  environment: z.literal("sandbox"), synthetic: z.literal(true),
  tenantId: tenant, entityId: z.uuid(), accountId: z.uuid(),
  permission: z.literal("transactions"), transactionsReady: z.literal(true),
  expiresAt: z.number().int().positive(), token: z.string().min(1).max(8192).regex(/^[!-~]+$/),
  ...range,
});
const querySchema = z.strictObject({ tenantId: tenant, ...range, page: z.number().int().min(0).max(1000000) });
const envelope = z.object({
  status: z.literal("OK"),
  data: z.object({
    type: z.literal("transactions"),
    transactions: z.array(z.object({
      account_id: z.uuid().optional(), entity_id: z.uuid().optional(),
      transaction_id: z.string().min(1).max(512),
      credit_debit_indicator: z.enum(["CREDIT","DEBIT"]),
      transaction_mutability: z.string().min(1),
    })).max(50),
    page: z.object({ number: z.number().int().nonnegative(), size: z.literal(50),
      total_elements: z.number().int().nonnegative(), total_pages: z.number().int().nonnegative() }),
  }),
});
type Grant = z.input<typeof grantSchema>;
type PreviewQuery = z.input<typeof querySchema>;

export async function previewBankSandboxPage(grant: Grant, query: PreviewQuery) {
  if (process.env.HRB_APP_SCOPE !== "business" ||
      !["development","test"].includes(process.env.NODE_ENV ?? "")) return { status: "DISABLED" } as const;
  const settings = grantSchema.safeParse(grant);
  const request = querySchema.safeParse(query);
  if (!settings.success || !request.success) return { status: "DENIED" } as const;
  const g = settings.data, q = request.data;
  if (g.tenantId !== q.tenantId || g.expiresAt <= Date.now() ||
      q.start > q.end || q.start < g.start || q.end > g.end) return { status: "DENIED" } as const;
  const url = new URL("https://sandbox.sa.leantech.me/data/v2/accounts/" + g.accountId + "/transactions");
  url.search = new URLSearchParams({entity_id: g.entityId, start_date: q.start, end_date: q.end,
    size: "50", page: String(q.page)}).toString();
  let response: Response | undefined;
  try {
    response = await fetch(url, {method: "GET", redirect: "error", credentials: "omit", cache: "no-store",
      headers: {Authorization: "Bearer " + g.token, Accept: "application/json"}, signal: AbortSignal.timeout(10000)});
    if (response.status !== 200 || response.redirected || !response.body ||
        !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) return {status:"UNAVAILABLE"} as const;
    const parts: Uint8Array[] = [];
    let bytes = 0;
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      bytes += part.byteLength;
      if (bytes > 1024 * 1024) return {status:"INVALID_RESPONSE"} as const;
      parts.push(part);
    }
    const parsed = envelope.safeParse(JSON.parse(Buffer.concat(parts).toString("utf8")));
    if (!parsed.success) return {status:"INVALID_RESPONSE"} as const;
    const {page, transactions: rows} = parsed.data.data;
    if (page.number !== q.page || page.total_pages !== Math.ceil(page.total_elements / page.size) ||
        page.number >= Math.max(1, page.total_pages) ||
        rows.length !== Math.min(page.size, page.total_elements - page.number * page.size) ||
        new Set(rows.map(r => r.transaction_id)).size !== rows.length ||
        rows.some(row => (row.account_id && row.account_id !== g.accountId) ||
                         (row.entity_id && row.entity_id !== g.entityId))) return {status:"INVALID_RESPONSE"} as const;
    if (g.expiresAt <= Date.now()) return {status:"DENIED"} as const;
    const credits = rows.filter(row => row.credit_debit_indicator === "CREDIT").length;
    return {status:"SANDBOX_PREVIEW", credits, debits:rows.length - credits,
      mutable:rows.filter(row => row.transaction_mutability === "MUTABLE").length,
      nextPage:page.number + 1 < page.total_pages ? page.number + 1 : null} as const;
  } catch { return {status:"UNAVAILABLE"} as const; }
  finally { await response?.body?.cancel().catch(() => {}); }
}
