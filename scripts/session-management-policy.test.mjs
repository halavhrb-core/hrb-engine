import assert from "node:assert/strict";
import test from "node:test";
import { safeSessionDevice, validSessionTarget } from "../server/auth/sessionManagementPolicy.ts";

test("classifies iPhone Safari without returning the raw user agent", () => {
  assert.deepEqual(
    safeSessionDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"),
    { device: "IPHONE_IPAD", browser: "SAFARI" },
  );
});

test("classifies Android Chrome", () => {
  assert.deepEqual(
    safeSessionDevice("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"),
    { device: "ANDROID", browser: "CHROME" },
  );
});

test("prefers Edge over its embedded Chrome token", () => {
  assert.deepEqual(
    safeSessionDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36 Edg/130.0"),
    { device: "WINDOWS", browser: "EDGE" },
  );
});

test("classifies Firefox on Linux", () => {
  assert.deepEqual(
    safeSessionDevice("Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0"),
    { device: "LINUX", browser: "FIREFOX" },
  );
});

test("does not infer a device or browser from missing input", () => {
  assert.deepEqual(safeSessionDevice(null), { device: "UNKNOWN", browser: "UNKNOWN" });
});

test("accepts only positive safe integer session targets", () => {
  assert.equal(validSessionTarget(42), 42);
  for (const value of [0, -1, 1.5, "42", null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(validSessionTarget(value), null);
  }
});