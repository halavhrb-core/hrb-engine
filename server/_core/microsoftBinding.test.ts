import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { microsoftIdentityKey, resolveProvisionedUser } from "./microsoftOAuth";

const { execute, ownerEmails } = vi.hoisted(() => ({
  execute: vi.fn<(query: SQL) => Promise<{ rows: object[] }>>(),
  ownerEmails: [] as string[],
}));
vi.mock("../db", () => ({ getDb: async () => ({ execute }) }));
vi.mock("./env", () => ({ ENV: { ownerMicrosoftEmails: ownerEmails } }));
vi.mock("./sdk", () => ({ sdk: {} }));
vi.mock("./subscriberProvisioning", () => ({}));

const key = microsoftIdentityKey("tenant-a", "subject-a");
const record = {
  id: 51, openid: "subscriber", role: "user", status: "active",
  email: "person@example.test", tenant_id: "tenant-hrb",
  oauth_provider: "microsoft", oauth_provider_id: key,
};

describe("Microsoft sign-in resolves the existing provider binding", () => {
  beforeEach(() => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "51");
    execute.mockReset().mockResolvedValue({ rows: [record] });
    ownerEmails.splice(0);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("selects only by the signed tenant and subject without updating the account", async () => {
    expect(await resolveProvisionedUser(key, record.email)).toEqual(record);
    expect(execute).toHaveBeenCalledTimes(1);
    const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
    expect(query.sql).toMatch(/WHERE oauth_provider = 'microsoft' AND oauth_provider_id = \$1\s+LIMIT 2/);
    expect(query.params).toEqual([key]);
    expect(query.sql).not.toMatch(/INSERT|UPDATE|DELETE/i);
    expect(microsoftIdentityKey("TENANT-A", "subject-a")).toBe(key);
  });

  it.each([["tenant-a", "other-subject"], ["other-tenant", "subject-a"]])(
    "does not grant access by matching email alone for %s / %s", async (tenant, subject) => {
      expect(await resolveProvisionedUser(microsoftIdentityKey(tenant, subject), record.email)).toBeNull();
    },
  );

  it.each([
    { status: "suspended" }, { status: "disabled" }, { oauth_provider: "google" },
    { oauth_provider_id: null }, { oauth_provider: null }, { openid: " " },
  ])("rejects inactive and unbound rows %o", async diff => {
    execute.mockResolvedValueOnce({ rows: [{ ...record, ...diff }] });
    expect(await resolveProvisionedUser(key, record.email)).toBeNull();
  });

  it("rejects missing or ambiguous identities even if one row is an owner", async () => {
    execute.mockResolvedValueOnce({ rows: [] });
    expect(await resolveProvisionedUser(key, record.email)).toBeNull();
    execute.mockResolvedValueOnce({ rows: [{ ...record, role: "admin" }, { ...record, id: 52 }] });
    expect(await resolveProvisionedUser(key, record.email)).toBeNull();
  });

  it("retains both the stored address and the extra platform owner allow-list", async () => {
    const owner = { ...record, role: "admin" };
    execute.mockResolvedValue({ rows: [owner] });
    expect(await resolveProvisionedUser(key, "different@example.test")).toBeNull();
    ownerEmails.push("other@example.test");
    expect(await resolveProvisionedUser(key, owner.email)).toBeNull();
    ownerEmails.push(owner.email);
    expect(await resolveProvisionedUser(key, owner.email.toUpperCase())).toEqual(owner);
  });
});
