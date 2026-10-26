import assert from "node:assert/strict";
import test from "node:test";

import { validateDisposableWhatsAppDatabaseUrl } from "./whatsappAcceptanceSafety.ts";

test("accepts explicit numeric-loopback disposable PostgreSQL endpoints", () => {
  assert.equal(
    validateDisposableWhatsAppDatabaseUrl(
      "postgres://synthetic:secret@127.0.0.1:5432/hrb_test",
    ).hostname,
    "127.0.0.1",
  );
  assert.equal(
    validateDisposableWhatsAppDatabaseUrl(
      "postgresql://synthetic:secret@[::1]:5432/hrb_test",
    ).hostname,
    "[::1]",
  );
});

test("rejects DNS, remote, ambiguous and non-disposable endpoints", () => {
  const rejected = [
    "postgres://synthetic:secret@localhost:5432/hrb_test",
    "postgres://synthetic:secret@10.0.0.8:5432/hrb_test",
    "postgres://synthetic:secret@203.0.113.9:5432/hrb_test",
    "postgres://synthetic:secret@127.0.0.1/hrb_test",
    "postgres://synthetic:secret@127.0.0.1:5432/hrb_production",
    "postgres://synthetic:secret@127.0.0.1:5432/hrb_test?sslmode=require",
    "mysql://synthetic:secret@127.0.0.1:5432/hrb_test",
    "not-a-url",
  ];
  for (const databaseUrl of rejected) {
    assert.throws(
      () => validateDisposableWhatsAppDatabaseUrl(databaseUrl),
      /WHATSAPP_DISPOSABLE_DATABASE_/,
      databaseUrl,
    );
  }
});
