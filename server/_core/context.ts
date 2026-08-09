import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { users, type User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { verifyAccessToken } from "../auth/sessions";
import { getDb } from "../db";
import { eq } from "drizzle-orm";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch {
    user = null;
  }

  // Fallback: try custom JWT from Authorization header (our auth system)
  if (!user) {
    const authHeader = opts.req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      try {
        const payload = await verifyAccessToken(token);
        if (payload) {
          const db = await getDb();
          if (db) {
            const rows = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
            if (rows[0]) user = rows[0];
          }
        }
      } catch {
        // Invalid custom JWT — ignore
      }
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
