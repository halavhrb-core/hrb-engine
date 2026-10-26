import assert from "node:assert/strict";
import test from "node:test";

import {
  SESSION_COOKIE_CLEAR_PLAN,
  terminateSession,
} from "../server/auth/sessionTerminationPolicy.ts";
import {
  ACCESS_COOKIE_NAME,
  COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from "../shared/const.ts";

test("covers access, refresh and legacy cookies with their real paths", () => {
  assert.deepEqual(SESSION_COOKIE_CLEAR_PLAN, [
    { name: ACCESS_COOKIE_NAME, path: "/" },
    { name: REFRESH_COOKIE_NAME, path: "/api/auth" },
    { name: COOKIE_NAME, path: "/" },
  ]);
});

test("clears every cookie without invoking revocation when refresh is absent", async () => {
  const cleared = [];
  let revocations = 0;
  const receipt = await terminateSession({
    refreshToken: null,
    revokeRefreshToken: async () => {
      revocations += 1;
      return true;
    },
    clearCookie: cookie => cleared.push(cookie),
  });

  assert.equal(revocations, 0);
  assert.deepEqual(cleared, SESSION_COOKIE_CLEAR_PLAN);
  assert.deepEqual(receipt, {
    state: "TERMINATED",
    localCookiesCleared: true,
    clearedCookieCount: 3,
    serverRefreshRevocation: "NO_REFRESH_TOKEN",
    retryRequired: false,
  });
});

test("treats a blank refresh token as absent", async () => {
  const receipt = await terminateSession({
    refreshToken: "   ",
    revokeRefreshToken: async () => {
      assert.fail("blank tokens must not be sent to the revoker");
    },
    clearCookie: () => undefined,
  });
  assert.equal(receipt.serverRefreshRevocation, "NO_REFRESH_TOKEN");
  assert.equal(receipt.state, "TERMINATED");
});

test("revokes the exact refresh token before clearing cookies", async () => {
  const events = [];
  const receipt = await terminateSession({
    refreshToken: "opaque-refresh",
    revokeRefreshToken: async token => {
      events.push(["revoke", token]);
      return true;
    },
    clearCookie: cookie => events.push(["clear", cookie.name, cookie.path]),
  });

  assert.deepEqual(events[0], ["revoke", "opaque-refresh"]);
  assert.equal(events.filter(event => event[0] === "clear").length, 3);
  assert.equal(receipt.serverRefreshRevocation, "REVOKED");
  assert.equal(receipt.state, "TERMINATED");
  assert.equal(receipt.retryRequired, false);
});

test("reports unavailable server revocation without claiming full termination", async () => {
  const receipt = await terminateSession({
    refreshToken: "opaque-refresh",
    revokeRefreshToken: async () => false,
    clearCookie: () => undefined,
  });
  assert.equal(receipt.localCookiesCleared, true);
  assert.equal(receipt.serverRefreshRevocation, "UNAVAILABLE");
  assert.equal(receipt.state, "SERVER_REVOCATION_UNAVAILABLE");
  assert.equal(receipt.retryRequired, true);
});

test("still clears every cookie when the revoker throws", async () => {
  const cleared = [];
  const receipt = await terminateSession({
    refreshToken: "opaque-refresh",
    revokeRefreshToken: async () => {
      throw new Error("sensitive backend detail");
    },
    clearCookie: cookie => cleared.push(cookie),
  });
  assert.deepEqual(cleared, SESSION_COOKIE_CLEAR_PLAN);
  assert.equal(receipt.serverRefreshRevocation, "ERROR");
  assert.equal(receipt.state, "SERVER_REVOCATION_ERROR");
  assert.equal(receipt.retryRequired, true);
  assert.doesNotMatch(JSON.stringify(receipt), /sensitive backend detail/);
});

test("attempts all cookie clears and reports an incomplete local termination", async () => {
  const attempted = [];
  const receipt = await terminateSession({
    refreshToken: null,
    revokeRefreshToken: async () => true,
    clearCookie: cookie => {
      attempted.push(cookie.name);
      if (cookie.name === REFRESH_COOKIE_NAME) throw new Error("adapter failure");
    },
  });
  assert.deepEqual(
    attempted,
    SESSION_COOKIE_CLEAR_PLAN.map(cookie => cookie.name),
  );
  assert.equal(receipt.localCookiesCleared, false);
  assert.equal(receipt.clearedCookieCount, 2);
  assert.equal(receipt.state, "LOCAL_COOKIE_CLEAR_INCOMPLETE");
  assert.equal(receipt.retryRequired, true);
});

