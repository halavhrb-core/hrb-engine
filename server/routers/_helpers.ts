import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";
import { getDb } from "../db";
import { resolveTenantId as resolveCanonicalTenantId } from "../_core/tenant";

/**
 * Resolve the tenant identifier from trusted user context.
 *
 * This function previously returned a **number** and mapped the literal
 * "default" to 1, while server/_core/tenant.ts exported a function of the same
 * name that returned a **string** and rejected "default" outright. Two
 * contradictory contracts were imported side by side — trpc.ts took the string
 * one, the sector routers here took the numeric one — so every sector query
 * compared a number against tenant_id, a varchar(64) column holding values like
 * 'burq-ghaith'. That mismatch is why customers, vehicles, shipments and trips
 * could not compile even though their isolation logic was written correctly.
 *
 * The deployed database settles which contract is right. tenants.id is
 * varchar(64) with rows 'burq-ghaith' and 'rival-logistics', and the tenant_id
 * column on all 40+ scoped tables is varchar(64) to match. Numeric tenant
 * identifiers belong to the unapplied MySQL generation and have no counterpart in
 * the live schema, so the string contract is canonical and this module delegates
 * to it rather than keeping a second definition alive.
 *
 * See release-evidence/TENANT_ID_TYPE_CONFLICT.md and
 * release-evidence/TENANT_COLUMNS_CONFIRMED.md.
 */
export function resolveTenantId(user: User | null): string {
  return resolveCanonicalTenantId(user);
}

/** Never convert an infrastructure outage into an empty business result. */
export async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "قاعدة البيانات غير متاحة حاليًا",
    });
  }

  return db;
}
