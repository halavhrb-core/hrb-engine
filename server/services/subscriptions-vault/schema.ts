import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

const categorySql = sql`'google','ai','plugin','infra','mobile'`;
const billingSql = sql`'seat','api_credit','hosting_domain','trial'`;
const statusSql = sql`'active','expiring_soon','expired','payment_declined','trial'`;
const sourceSql = sql`'api','receipt_email','manual_verified'`;
const actionSql = sql`'renew','subscribe','topup','upgrade'`;
const approvalSql = sql`'QUOTED','APPROVED_ONCE','EXECUTED','BLOCKED','EXPIRED'`;

export const subscriptionItems = pgTable("subscription_items", {
  id: uuid("id").primaryKey(),
  slug: varchar("slug", { length: 128 }).notNull(),
  provider: varchar("provider", { length: 128 }).notNull(),
  title: varchar("title", { length: 256 }).notNull(),
  category: varchar("category", { length: 32 }).notNull(),
  billingModel: varchar("billing_model", { length: 32 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  costAmountMinor: integer("cost_amount_minor").notNull(),
  currency: varchar("currency", { length: 8 }).notNull(),
  normalizedMonthlySarHalalas: integer("normalized_monthly_sar_halalas").notNull(),
  walletBalanceMinor: integer("wallet_balance_minor").notNull().default(0),
  autoRenew: boolean("auto_renew").notNull().default(false),
  renewalAt: timestamp("renewal_at", { withTimezone: true }),
  targetDomainOrAccount: varchar("target_domain_or_account", { length: 256 }),
  sslStatus: varchar("ssl_status", { length: 32 }),
  sourceType: varchar("source_type", { length: 32 }).notNull(),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().notNull().default({}),
}, table => [
  uniqueIndex("subscription_items_slug_uq").on(table.slug),
  index("subscription_items_category_idx").on(table.category),
  index("subscription_items_status_idx").on(table.status),
  index("subscription_items_renewal_idx").on(table.renewalAt),
  index("subscription_items_provider_idx").on(table.provider),
  check("subscription_items_category_ck", sql`${table.category} in (${categorySql})`),
  check("subscription_items_billing_ck", sql`${table.billingModel} in (${billingSql})`),
  check("subscription_items_status_ck", sql`${table.status} in (${statusSql})`),
  check("subscription_items_source_ck", sql`${table.sourceType} in (${sourceSql})`),
]);

export const subscriptionSyncReceipts = pgTable("subscription_sync_receipts", {
  id: uuid("id").primaryKey(),
  itemId: uuid("item_id").references(() => subscriptionItems.id, { onDelete: "restrict" }),
  traceId: varchar("trace_id", { length: 64 }).notNull(),
  connectorName: varchar("connector_name", { length: 64 }).notNull(),
  httpStatus: integer("http_status"),
  latencyMs: integer("latency_ms").notNull(),
  rawHash: varchar("raw_hash", { length: 64 }).notNull(),
  errorFingerprint: varchar("error_fingerprint", { length: 64 }),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  checkStatus: varchar("check_status", { length: 32 }).notNull(),
}, table => [
  uniqueIndex("subscription_sync_receipts_raw_hash_uq").on(table.rawHash),
  index("subscription_sync_receipts_item_idx").on(table.itemId, table.checkedAt),
  index("subscription_sync_receipts_connector_idx").on(table.connectorName, table.checkedAt),
]);

export const subscriptionSpendApprovals = pgTable("subscription_spend_approvals", {
  id: uuid("id").primaryKey(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
  itemId: uuid("item_id").notNull().references(() => subscriptionItems.id, { onDelete: "restrict" }),
  actionType: varchar("action_type", { length: 32 }).notNull(),
  quotedAmountMinor: integer("quoted_amount_minor").notNull(),
  maxAllowedMinor: integer("max_allowed_minor").notNull(),
  currency: varchar("currency", { length: 8 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  jwsTokenHash: varchar("jws_token_hash", { length: 64 }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  approvedBy: varchar("approved_by", { length: 128 }),
  executionReceiptJson: jsonb("execution_receipt_json").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("subscription_spend_approvals_key_uq").on(table.idempotencyKey),
  uniqueIndex("subscription_spend_approvals_jws_uq").on(table.jwsTokenHash),
  index("subscription_spend_approvals_item_idx").on(table.itemId, table.createdAt),
  index("subscription_spend_approvals_status_idx").on(table.status),
  check("subscription_spend_approvals_action_ck", sql`${table.actionType} in (${actionSql})`),
  check("subscription_spend_approvals_status_ck", sql`${table.status} in (${approvalSql})`),
]);

export type SubscriptionItemRow = typeof subscriptionItems.$inferSelect;
export type SubscriptionReceiptRow = typeof subscriptionSyncReceipts.$inferSelect;
export type SubscriptionSpendRow = typeof subscriptionSpendApprovals.$inferSelect;
