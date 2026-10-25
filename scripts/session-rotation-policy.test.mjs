import assert from "node:assert/strict";
import test from "node:test";
import {
  REFRESH_RETRY_GRACE_MS,
  classifyLockedRefreshSession,
  deriveRefreshSuccessor,
  hashRefreshToken,
  refreshRetryDeadline,
} from "../server/auth/sessionRotationPolicy.ts";

const secret = "synthetic-session-rotation-secret-at-least-32-characters";
const token = "a".repeat(128);
const presentedHash = hashRefreshToken(token);

test("derives one deterministic opaque successor without storing the raw token", () => {
  const successor = deriveRefreshSuccessor(token, secret);
  assert.equal(successor.length, 128);
  assert.equal(successor, deriveRefreshSuccessor(token, secret));
  assert.notEqual(successor, token);
  assert.notEqual(hashRefreshToken(successor), presentedHash);
});

test("rejects missing input or an undersized server secret", () => {
  assert.throws(() => deriveRefreshSuccessor("", secret), /REFRESH_ROTATION_SECRET_INVALID/);
  assert.throws(() => deriveRefreshSuccessor(token, "short"), /REFRESH_ROTATION_SECRET_INVALID/);
});

test("rotates one live unrevoked row", () => {
  assert.equal(classifyLockedRefreshSession({ revoked: false, expiresAt: new Date(20_000), refreshToken: presentedHash }, presentedHash, 10_000), "ROTATE");
});

test("returns the recorded successor only inside the retry grace window", () => {
  assert.equal(classifyLockedRefreshSession({ revoked: true, expiresAt: new Date(20_000), refreshToken: "successor-hash" }, presentedHash, 10_000), "RETRY_SUCCESSOR");
  assert.equal(classifyLockedRefreshSession({ revoked: true, expiresAt: new Date(9_999), refreshToken: "successor-hash" }, presentedHash, 10_000), "REUSE_REVOKE_ALL");
});

test("does not mistake logout revocation for a refresh retry", () => {
  assert.equal(classifyLockedRefreshSession({ revoked: true, expiresAt: new Date(20_000), refreshToken: presentedHash }, presentedHash, 10_000), "REUSE_REVOKE_ALL");
});

test("marks an expired live row without granting a successor", () => {
  assert.equal(classifyLockedRefreshSession({ revoked: false, expiresAt: new Date(10_000), refreshToken: presentedHash }, presentedHash, 10_000), "EXPIRED");
});

test("uses a bounded ten-second retry deadline", () => {
  const now = Date.UTC(2026, 9, 25, 12, 0, 0);
  assert.equal(refreshRetryDeadline(now).getTime(), now + REFRESH_RETRY_GRACE_MS);
});
