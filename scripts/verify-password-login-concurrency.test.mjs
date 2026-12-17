import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const credential = await readFile(
  new URL("../server/_core/passwordCredential.ts", import.meta.url),
  "utf8",
);

test("failed attempts increment atomically and cannot cross a password rotation", () => {
  assert.match(
    credential,
    /failed_attempts = COALESCE\(failed_attempts, 0\) \+ 1/,
  );
  assert.match(
    credential,
    /WHEN COALESCE\(failed_attempts, 0\) \+ 1 >= \$\{MAX_FAILED_ATTEMPTS\}/,
  );
  assert.match(
    credential,
    /THEN now\(\) \+ \$\{LOCKOUT_MINUTES\} \* interval '1 minute'/,
  );
  assert.match(
    credential,
    /WHERE user_id = \$\{row\.user_id\}[\s\S]*AND password_hash = \$\{row\.password_hash\}/,
  );
  assert.doesNotMatch(
    credential,
    /const attempts = \(row\.failed_attempts \?\? 0\) \+ 1/,
  );
  assert.doesNotMatch(credential, /sql\.raw\(/);
});

test("successful login compare-and-swaps the verified hash and current lock state", () => {
  const success = credential.slice(
    credential.indexOf("const cleared = await database.execute"),
  );
  assert.notEqual(success.length, credential.length);
  assert.match(success, /WHERE user_id = \$\{row\.user_id\}/);
  assert.match(success, /AND password_hash = \$\{row\.password_hash\}/);
  assert.match(
    success,
    /AND \(locked_until IS NULL OR locked_until <= now\(\)\)/,
  );
  assert.match(success, /RETURNING user_id/);
  assert.match(
    success,
    /if \(cleared\.rows\.length !== 1\)[\s\S]*status: "invalid_credentials"/,
  );
});
