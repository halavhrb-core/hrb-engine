import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { VaultCategory, VaultItemView, VaultReceiptView, VaultSpendAction } from "../../../shared/subscriptions-vault";
import {
  subscriptionItems,
  subscriptionSpendApprovals,
  subscriptionSyncReceipts,
  type SubscriptionItemRow,
  type SubscriptionSpendRow,
} from "./schema";
import type { ReceiptExtract } from "./connectors/receiptWebhookIngestor";

export type VaultDb = PgDatabase<any, any, any>;

export interface NewVaultItem {
  slug: string;
  provider: string;
  title: string;
  category: VaultCategory;
  billingModel: "seat" | "api_credit" | "hosting_domain" | "trial";
  status: "active" | "expiring_soon" | "expired" | "payment_declined" | "trial";
  costAmountMinor: number;
  currency: string;
  normalizedMonthlySarHalalas: number;
  walletBalanceMinor: number;
  autoRenew: boolean;
  renewalAt: Date | null;
  targetDomainOrAccount: string | null;
  sslStatus: string | null;
  sourceType: "api" | "receipt_email" | "manual_verified";
  metadataJson?: Record<string, unknown>;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function toItemView(row: SubscriptionItemRow, receipt: VaultReceiptView | null): VaultItemView {
  return {
    id: row.id,
    slug: row.slug,
    provider: row.provider,
    title: row.title,
    category: row.category as VaultItemView["category"],
    billingModel: row.billingModel as VaultItemView["billingModel"],
    status: row.status as VaultItemView["status"],
    costAmountMinor: Number(row.costAmountMinor),
    currency: row.currency,
    normalizedMonthlySarHalalas: Number(row.normalizedMonthlySarHalalas),
    walletBalanceMinor: Number(row.walletBalanceMinor),
    autoRenew: row.autoRenew,
    renewalAt: iso(row.renewalAt),
    targetDomainOrAccount: row.targetDomainOrAccount,
    sslStatus: row.sslStatus,
    sourceType: row.sourceType as VaultItemView["sourceType"],
    lastSyncedAt: iso(row.lastSyncedAt),
    lastReceipt: receipt,
  };
}

export async function insertVaultItem(db: VaultDb, input: NewVaultItem): Promise<SubscriptionItemRow> {
  const [row] = await db.insert(subscriptionItems).values({
    id: randomUUID(),
    slug: input.slug,
    provider: input.provider,
    title: input.title,
    category: input.category,
    billingModel: input.billingModel,
    status: input.status,
    costAmountMinor: input.costAmountMinor,
    currency: input.currency,
    normalizedMonthlySarHalalas: input.normalizedMonthlySarHalalas,
    walletBalanceMinor: input.walletBalanceMinor,
    autoRenew: input.autoRenew,
    renewalAt: input.renewalAt,
    targetDomainOrAccount: input.targetDomainOrAccount,
    sslStatus: input.sslStatus,
    sourceType: input.sourceType,
    metadataJson: input.metadataJson ?? {},
  }).returning();
  if (!row) throw new Error("VAULT_INSERT_FAILED");
  return row;
}

export async function listVaultItems(db: VaultDb): Promise<SubscriptionItemRow[]> {
  return db.select().from(subscriptionItems).orderBy(subscriptionItems.title);
}

export async function listVaultReceipts(db: VaultDb) {
  return db.select().from(subscriptionSyncReceipts).orderBy(desc(subscriptionSyncReceipts.checkedAt));
}

export async function findReceiptByHash(db: VaultDb, rawHash: string) {
  const [row] = await db.select().from(subscriptionSyncReceipts).where(eq(subscriptionSyncReceipts.rawHash, rawHash)).limit(1);
  return row ?? null;
}

export async function insertSyncReceipt(db: VaultDb, input: {
  itemId: string | null;
  traceId: string;
  connectorName: string;
  httpStatus: number | null;
  latencyMs: number;
  rawHash: string;
  errorFingerprint: string | null;
  checkStatus: string;
  checkedAt?: Date;
}) {
  const [row] = await db.insert(subscriptionSyncReceipts).values({
    id: randomUUID(),
    itemId: input.itemId,
    traceId: input.traceId,
    connectorName: input.connectorName,
    httpStatus: input.httpStatus,
    latencyMs: input.latencyMs,
    rawHash: input.rawHash,
    errorFingerprint: input.errorFingerprint,
    checkStatus: input.checkStatus,
    checkedAt: input.checkedAt ?? new Date(),
  }).returning();
  if (!row) throw new Error("VAULT_RECEIPT_INSERT_FAILED");
  return row;
}

export async function updateItemProbe(db: VaultDb, itemId: string, patch: { sslStatus?: string; lastSyncedAt?: Date; renewalAt?: Date | null; costAmountMinor?: number; normalizedMonthlySarHalalas?: number; currency?: string }) {
  await db.update(subscriptionItems).set({
    sslStatus: patch.sslStatus,
    lastSyncedAt: patch.lastSyncedAt,
    renewalAt: patch.renewalAt,
    costAmountMinor: patch.costAmountMinor,
    normalizedMonthlySarHalalas: patch.normalizedMonthlySarHalalas,
    currency: patch.currency,
  }).where(eq(subscriptionItems.id, itemId));
}

export async function upsertReceiptItem(db: VaultDb, extract: ReceiptExtract): Promise<SubscriptionItemRow> {
  const [existing] = await db.select().from(subscriptionItems).where(eq(subscriptionItems.slug, extract.slug)).limit(1);
  if (!existing) {
    return insertVaultItem(db, {
      slug: extract.slug,
      provider: extract.provider,
      title: extract.title,
      category: extract.category,
      billingModel: extract.billingModel,
      status: "active",
      costAmountMinor: extract.costAmountMinor,
      currency: extract.currency,
      normalizedMonthlySarHalalas: extract.normalizedMonthlySarHalalas,
      walletBalanceMinor: 0,
      autoRenew: true,
      renewalAt: extract.renewalAt ? new Date(extract.renewalAt) : null,
      targetDomainOrAccount: null,
      sslStatus: null,
      sourceType: "receipt_email",
      metadataJson: { invoiceId: extract.invoiceId },
    });
  }
  const [updated] = await db.update(subscriptionItems).set({
    provider: extract.provider,
    title: extract.title,
    category: extract.category,
    billingModel: extract.billingModel,
    costAmountMinor: extract.costAmountMinor,
    currency: extract.currency,
    normalizedMonthlySarHalalas: extract.normalizedMonthlySarHalalas,
    renewalAt: extract.renewalAt ? new Date(extract.renewalAt) : existing.renewalAt,
    lastSyncedAt: new Date(),
    sourceType: "receipt_email",
    metadataJson: { ...(existing.metadataJson ?? {}), invoiceId: extract.invoiceId },
  }).where(eq(subscriptionItems.id, existing.id)).returning();
  return updated ?? existing;
}

export async function insertQuote(db: VaultDb, input: {
  idempotencyKey: string;
  itemId: string;
  actionType: VaultSpendAction;
  quotedAmountMinor: number;
  maxAllowedMinor: number;
  currency: string;
  expiresAt: Date;
  approvedBy: string | null;
}): Promise<SubscriptionSpendRow> {
  const [row] = await db.insert(subscriptionSpendApprovals).values({
    id: randomUUID(),
    idempotencyKey: input.idempotencyKey,
    itemId: input.itemId,
    actionType: input.actionType,
    quotedAmountMinor: input.quotedAmountMinor,
    maxAllowedMinor: input.maxAllowedMinor,
    currency: input.currency,
    status: "QUOTED",
    expiresAt: input.expiresAt,
    approvedBy: input.approvedBy,
  }).returning();
  if (!row) throw new Error("VAULT_QUOTE_INSERT_FAILED");
  return row;
}

export async function findQuote(db: VaultDb, idempotencyKey: string): Promise<SubscriptionSpendRow | null> {
  const [row] = await db.select().from(subscriptionSpendApprovals).where(eq(subscriptionSpendApprovals.idempotencyKey, idempotencyKey)).limit(1);
  return row ?? null;
}

export async function findSpendByTokenHash(db: VaultDb, hash: string): Promise<SubscriptionSpendRow | null> {
  const [row] = await db.select().from(subscriptionSpendApprovals).where(eq(subscriptionSpendApprovals.jwsTokenHash, hash)).limit(1);
  return row ?? null;
}

export async function lockSpend(db: VaultDb, id: string, patch: {
  status: "EXECUTED" | "BLOCKED" | "EXPIRED";
  jwsTokenHash: string | null;
  executionReceiptJson: Record<string, unknown>;
  approvedBy?: string | null;
}): Promise<boolean> {
  const updated = await db.update(subscriptionSpendApprovals).set({
    status: patch.status,
    jwsTokenHash: patch.jwsTokenHash,
    executionReceiptJson: patch.executionReceiptJson,
    approvedBy: patch.approvedBy,
  }).where(and(
    eq(subscriptionSpendApprovals.id, id),
    eq(subscriptionSpendApprovals.status, "QUOTED"),
  )).returning({ id: subscriptionSpendApprovals.id });
  return updated.length === 1;
}
