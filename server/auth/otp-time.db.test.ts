import { readFileSync } from "node:fs";
import pg from "pg";
import { describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;

suite("OTP clock migration", () => {
  it("invalidates legacy codes once and preserves prior usage across time zones", async () => {
    if (!/test|verify|acceptance|e2e/.test(new URL(databaseUrl!).pathname.toLowerCase())) {
      throw new Error("DISPOSABLE_DATABASE_REQUIRED");
    }
    const migration = readFileSync(new URL("../../drizzle/0073_otp_timestamptz.sql", import.meta.url), "utf8");
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL search_path = pg_temp");
      await client.query("SET LOCAL TIME ZONE 'Asia/Riyadh'");
      await client.query(`
        CREATE TEMP TABLE otp_codes (
          id int PRIMARY KEY, created_at timestamp NOT NULL DEFAULT now(),
          expires_at timestamp NOT NULL, used boolean NOT NULL DEFAULT false,
          used_at timestamp, attempts int NOT NULL DEFAULT 0,
          CHECK (NOT used OR used_at IS NOT NULL)
        ) ON COMMIT DROP;
        INSERT INTO otp_codes VALUES
          (1, '2026-01-01 12:00', '2026-01-01 09:05', true, '2026-01-01 09:01', 2),
          (2, now(), now() + interval '1 day', false, NULL, 3)
      `);
      await client.query(migration);
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await client.query("INSERT INTO otp_codes(id,expires_at) VALUES (3,now()+interval '5 minutes')");
      await client.query(migration);
      const { rows } = await client.query(`
        SELECT id, used, attempts, used_at IS NOT NULL AS stamped,
          extract(epoch FROM expires_at - created_at)::int AS lifetime,
          extract(epoch FROM used_at - created_at)::int AS consumed_after
        FROM otp_codes ORDER BY id
      `);
      expect(rows[0]).toMatchObject({ used: true, attempts: 2, lifetime: 300, consumed_after: 60 });
      expect(rows[1]).toMatchObject({ used: true, attempts: 3, stamped: true });
      expect(rows[2]).toMatchObject({ used: false, stamped: false, lifetime: 300 });
    } finally {
      try { await client.query("ROLLBACK"); } finally { await client.end(); }
    }
  });
});
