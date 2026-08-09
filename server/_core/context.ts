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

      // Try demo/base64 token first (preview mode — no DB required)
      try {
        const decoded = JSON.parse(Buffer.from(token, "base64").toString("utf8")) as {
          email?: string; role?: string; name?: string; tenantName?: string; exp?: number;
        };
        if (decoded?.email && decoded?.role && decoded?.exp && decoded.exp > Date.now()) {
          user = {
            id: 1,
            email: decoded.email,
            name: decoded.name || "Demo User",
            role: (decoded.role === "admin" || decoded.role === "owner" ? "admin" : "user") as User["role"],
            status: "active",
            openId: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          } as unknown as User;
        }
      } catch { /* not a demo token */ }

      // Try real JWT if demo failed
      if (!user) {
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
  }

  // Also check cookie-based session token
  if (!user) {
    const cookieToken = opts.req.cookies?.["hrb_session"];
    if (cookieToken) {
      try {
        const decoded = JSON.parse(Buffer.from(cookieToken, "base64").toString("utf8")) as {
          email?: string; role?: string; name?: string; exp?: number;
        };
        if (decoded?.email && decoded?.exp && decoded.exp > Date.now()) {
          user = {
            id: 1,
            email: decoded.email,
            name: decoded.name || "Demo User",
            role: "admin" as User["role"],
            status: "active",
            openId: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          } as unknown as User;
        }
      } catch { /* ignore */ }
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
