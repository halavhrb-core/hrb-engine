import { describe, expect, it } from "vitest";
import { sanitizeAuditValue } from "./auditRecorder";

describe("audit payload redaction", () => {
  it("redacts sensitive keys recursively without discarding ordinary evidence", () => {
    const input = {
      outcome: "blocked",
      nested: {
        authorization: "synthetic-bearer-value",
        password: "synthetic-password-value",
        count: 2,
      },
    };

    expect(sanitizeAuditValue(input)).toEqual({
      outcome: "blocked",
      nested: {
        authorization: "[REDACTED]",
        password: "[REDACTED]",
        count: 2,
      },
    });
  });

  it("redacts credentials embedded in connection strings and bearer values", () => {
    expect(
      sanitizeAuditValue("postgresql://user:synthetic-value@db.internal/hrb"),
    ).toBe("[REDACTED]");
    expect(sanitizeAuditValue("Bearer synthetic-token-value-1234567890")).toBe(
      "[REDACTED]",
    );
  });
});
