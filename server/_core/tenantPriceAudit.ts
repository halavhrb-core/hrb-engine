import { createPublicKey, verify } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  inventoryItems, invoices, retailGoodsReceiptLines, retailGoodsReceipts,
  retailPurchaseRequestLines, retailPurchaseRequests, tenantMemberships, tenants,
} from "../../drizzle/schema";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { getDb } from "../db";
import { isDammamRuntime, zoneOf } from "./agentZones";
import { resolveTenantId, type TenantAwareUser } from "./tenant";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_LINES = 200;
const money = z.string().regex(/^(0|[1-9]\d{0,11})\.\d{2}$/);
const gtin = z.string().regex(/^(?:\d{8}|\d{12,14})$/).refine(value =>
  [...value].reverse().reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0
  && !/^0+$/.test(value));
const publicQuote = z.object({
  gtin,
  currency: z.literal("SAR"),
  unit: z.literal("piece"),
  unitPrice: money.refine(value => value !== "0.00"),
  observedAt: z.string().datetime(),
  sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
}).strict();
const snapshot = z.object({
  schema: z.literal("HRB_WHOLESALE_V1"),
  producer: z.literal("market-research"),
  quotes: z.array(publicQuote).max(5000),
}).strict();
type Quote = z.infer<typeof publicQuote>;

async function localBytes(file: string, max: number) {
  if (!isAbsolute(file) || await realpath(file) !== file) throw new Error();
  const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const meta = await fd.stat();
    if (!meta.isFile() || meta.nlink !== 1 || meta.size < 1 || meta.size > max) throw new Error();
    const bytes = Buffer.alloc(meta.size + 1);
    const { bytesRead } = await fd.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== meta.size) throw new Error();
    return bytes.subarray(0, bytesRead);
  } finally {
    await fd.close();
  }
}

// The only inbound market data is a detached-signature snapshot. No tenant
// identifiers, product queries, documents or secrets are sent to an external API.
async function readPublicQuotes() {
  const file = process.env.HRB_VERIFIED_QUOTES_FILE;
  const pem = process.env.HRB_QUOTES_PUBLIC_KEY_PEM;
  if (!file || !pem) return { state: "NOT_CONFIGURED", quotes: [] } as const;
  try {
    const [bytes, sig] = await Promise.all([localBytes(file, 2_000_000), localBytes(file + ".sig", 128)]);
    const signature = sig.toString("utf8").trim();
    if (!pem.startsWith("-----BEGIN PUBLIC KEY-----") || !/^[A-Za-z0-9+/]{86}==$/.test(signature)) throw new Error();
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== "ed25519" || !verify(null, bytes, key, Buffer.from(signature, "base64"))) {
      throw new Error();
    }
    const { quotes } = snapshot.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    return { state: "VERIFIED", quotes } as const;
  } catch {
    return { state: "INVALID", quotes: [] } as const;
  }
}

const line = z.object({
  receipt_id: z.string().uuid(),
  line_id: z.string().regex(/^\d+$/),
  barcode: gtin,
  currency: publicQuote.shape.currency,
  unit: publicQuote.shape.unit,
  actual: money,
  received_ms: z.number().int().positive(),
});

function compareLine(item: z.infer<typeof line>, quotes: readonly Quote[], now: number) {
  if (item.received_ms > now) return null;
  let best: Quote | undefined;
  let latest = -Infinity;
  let ambiguous = false;
  for (const quote of quotes) {
    if (quote.gtin !== item.barcode || quote.currency !== item.currency || quote.unit !== item.unit) continue;
    const observed = Date.parse(quote.observedAt);
    if (!Number.isFinite(observed) || observed > item.received_ms || now - observed > MAX_AGE_MS) continue;
    if (observed > latest) {
      best = quote;
      latest = observed;
      ambiguous = false;
    } else if (observed === latest && best?.unitPrice !== quote.unitPrice) {
      ambiguous = true;
    }
  }
  if (!best || ambiguous) return null;

  // Decimal arithmetic in integer hundredths, never binary floating point.
  const diff = BigInt(item.actual.replace(".", "")) - BigInt(best.unitPrice.replace(".", ""));
  const abs = diff < 0n ? -diff : diff;
  return {
    receipt_id: item.receipt_id,
    line_id: item.line_id,
    currency: item.currency,
    unit: item.unit,
    actual_unit_price: item.actual,
    reference_unit_price: best.unitPrice,
    unit_delta: (diff < 0n ? "-" : "") + (abs / 100n).toString() + "." + String(abs % 100n).padStart(2, "0"),
    direction: diff > 0n ? "ABOVE" : diff < 0n ? "BELOW" : "EQUAL",
    observed_at: best.observedAt,
    source_sha256: best.sourceSha256,
  };
}

/** Local read for the authenticated tenant. A client cannot choose a tenant, file or quote. */
export async function readTenantPriceAudit(user: TenantAwareUser) {
  if (!isDammamRuntime() || zoneOf("inventory") !== "sovereign" || zoneOf("tenant-context") !== "sovereign"
    || user.status !== "active" || !user.openId?.trim() || !isPlatformOwnerIdentity(user)) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }

  const tenantId = resolveTenantId(user);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PRICE_AUDIT_UNAVAILABLE" });

  // Customer invoices have totals but no GTIN, currency or unit-price lines.
  // Never infer a join by matching invoice numbers, money, names or free text.
  const result = await db.execute(sql`
    WITH scope AS (
      SELECT tm.tenant_id
      FROM ${tenantMemberships} tm
      JOIN ${tenants} t ON t.id = tm.tenant_id AND t.is_active = true
      WHERE tm.user_open_id = ${user.openId} AND tm.tenant_id = ${tenantId} AND tm.status = 'active'
    )
    SELECT customer.invoice_count, purchased.*
    FROM scope s
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS invoice_count FROM ${invoices} inv
      WHERE inv.tenant_id = s.tenant_id AND inv.status NOT IN ('draft', 'cancelled')
    ) customer
    LEFT JOIN LATERAL (
      SELECT r.receipt_id, l.line_id::text, i.barcode, i.unit, p.currency,
        l.actual_unit_cost::text AS actual, floor(extract(epoch FROM r.received_at) * 1000)::float8 AS received_ms
      FROM ${retailGoodsReceipts} r
      JOIN ${retailGoodsReceiptLines} l ON l.tenant_id = r.tenant_id AND l.receipt_id = r.receipt_id
      JOIN ${retailPurchaseRequests} p ON p.tenant_id = r.tenant_id AND p.request_id = r.request_id
      JOIN ${retailPurchaseRequestLines} pl ON pl.tenant_id = p.tenant_id
        AND pl.request_id = p.request_id AND pl.line_id = l.request_line_id
      LEFT JOIN ${inventoryItems} i ON i.tenant_id = pl.tenant_id AND i.id = pl.item_id AND i.is_active
      WHERE r.tenant_id = s.tenant_id AND r.status = 'MATCHED'
        AND p.status IN ('PARTIALLY_RECEIVED', 'RECEIVED') AND l.received_quantity > 0
      ORDER BY r.received_at DESC, l.line_id DESC
      LIMIT ${MAX_LINES + 1}
    ) purchased ON true
  `);
  if (!result.rows.length) throw new TRPCError({ code: "FORBIDDEN" });
  const market = await readPublicQuotes();
  const rows = result.rows.filter(row => row.line_id != null);
  const recent = rows.slice(0, MAX_LINES);
  const now = Date.now();
  const comparisons = recent.flatMap(row => {
    const parsed = line.safeParse(row);
    if (!parsed.success) return [];
    const comparison = compareLine(parsed.data, market.quotes, now);
    return comparison ? [comparison] : [];
  });
  return {
    snapshot: market.state,
    customer_invoices: { count: Number(result.rows[0].invoice_count), status: "MISSING_PRODUCT_LINES" as const },
    supplier_invoice_lines: {
      reviewed: recent.length,
      truncated: rows.length > MAX_LINES,
      unmatched: recent.length - comparisons.length,
      comparisons,
    },
  };
}
