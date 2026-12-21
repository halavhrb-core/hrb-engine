import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { invalidRuntimeKeys } from "./preflight-hrb705.mjs";

const valid = {
  DATABASE_URL: "postgresql://example.invalid/hrb_test",
  JWT_SECRET: "x".repeat(32),
  HRB_ENCRYPTION_KEY: "a".repeat(64),
  HRB_SECRET_ENCRYPTION_KEY: "f".repeat(64),
};

test("accepts the four required settings without Redis", () => {
  assert.deepEqual(invalidRuntimeKeys(valid), []);
  assert.deepEqual(invalidRuntimeKeys({ ...valid, DATABASE_URL: "postgres:///hrb?host=/cloudsql/project:me-central2:db" }), []);
});

test("only the secret store accepts an existing 32-byte Base64 key", () => {
  const bytes = Buffer.alloc(32, 0xfb);
  const encoded = bytes.toString("base64");
  for (const value of [encoded, encoded.slice(0, -1), bytes.toString("base64url"), encoded + "\n"]) {
    assert.deepEqual(invalidRuntimeKeys({ ...valid, HRB_SECRET_ENCRYPTION_KEY: value }), []);
    assert.deepEqual(invalidRuntimeKeys({ ...valid, HRB_ENCRYPTION_KEY: value }), ["HRB_ENCRYPTION_KEY"]);
  }
});

test("rejects malformed Base64 and keys of the wrong length", () => {
  const encoded = Buffer.alloc(32).toString("base64");
  for (const value of [
    Buffer.alloc(31).toString("base64"), Buffer.alloc(33).toString("base64"),
    encoded + "=", "!" + encoded, encoded.slice(0, -2) + "B=",
  ]) {
    assert.deepEqual(invalidRuntimeKeys({ ...valid, HRB_SECRET_ENCRYPTION_KEY: value }), ["HRB_SECRET_ENCRYPTION_KEY"]);
  }
});

test("rejects each missing or malformed setting", () => {
  for (const [key, value] of Object.entries({
    DATABASE_URL: "https://example.invalid/database",
    JWT_SECRET: " ".repeat(32),
    HRB_ENCRYPTION_KEY: "a".repeat(63),
    HRB_SECRET_ENCRYPTION_KEY: "z".repeat(64),
  })) {
    for (const bad of [undefined, "", value]) {
      assert.deepEqual(invalidRuntimeKeys({ ...valid, [key]: bad }), [key]);
    }
  }
});

test("the CLI fails closed and reports only variable names", () => {
  const path = fileURLToPath(new URL("./preflight-hrb705.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [path], {
    env: { ...valid, DATABASE_URL: "sensitive-input", JWT_SECRET: "private-value" }, encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr.trim(), "HRB runtime preflight failed for DATABASE_URL, JWT_SECRET");
});
