import { describe, expect, it, afterEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { createAccessToken, verifyAccessToken } from "./sessions";

const stub = vi.hoisted(() => ({ db: vi.fn() }));
vi.mock("../db", () => ({ getDb: stub.db }));
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe("personal session membership", () => {
  it("rechecks the stored openId and rejects a removed membership on the next request", async () => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "");
    vi.stubEnv("JWT_SECRET", "unit-test-session-signing-only-1234567890");
    const user = { id: 764, openId: "synthetic-open-id", role: "admin", status: "active", tenantId: "t_private" };
    const execute = vi.fn()
      .mockResolvedValueOnce({ rows: [{ tenant_id: user.tenantId, tenant_role: "owner", is_active: true }] })
      .mockResolvedValueOnce({ rows: [] });
    let read = 0;
    stub.db.mockResolvedValue({ execute, select: (fields?: Record<string, unknown>) => ({
      from: () => ({ where: () => ({ limit: async () => {
        if (++read % 2) return [{ id: 82 }];
        return [fields ? Object.fromEntries(Object.entries(user).filter(([k]) => k in fields)) : user];
      } }) }),
    }) });
    const token = await createAccessToken(user.id, user.role, user.tenantId, 82);
    expect(await verifyAccessToken(token)).toMatchObject({ tenantId: user.tenantId, userId: user.id });
    expect(new PgDialect().sqlToQuery(execute.mock.calls[0][0]).params).toContain(user.openId);
    expect(await verifyAccessToken(token)).toBeNull();
    expect(execute).toHaveBeenCalledTimes(2);
  });
});
