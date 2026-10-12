import { describe, it, expect } from "vitest";
import {
  siteLiveAuthReturn,
  readSiteLiveInvitation,
  clearSiteLiveInvitation,
} from "../client/src/lib/siteLiveInvite";
const id = "11111111-1111-4111-8111-111111111111",
  token = "a".repeat(64);
const loc = {
  pathname: "/monitoring/connect",
  search: "?id=" + id,
  hash: "#invite=" + token,
};
function storage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
  };
}
describe("site-live invitation login privacy", () => {
  it("keeps the secret out of login query while retaining it in same-tab storage", () => {
    const s = storage();
    const next = siteLiveAuthReturn(loc, s, 1000);
    expect(next).toBe(loc.pathname + loc.search);
    expect(next).not.toContain(token);
    expect(readSiteLiveInvitation(id, "", s, 1001)).toBe(token);
  });
  it("does not consume another invitation id", () => {
    const s = storage();
    siteLiveAuthReturn(loc, s, 1000);
    expect(
      readSiteLiveInvitation(
        "22222222-2222-4222-8222-222222222222",
        "",
        s,
        1001
      )
    ).toBe("");
  });
  it("expires the local token and clears it after consent", () => {
    const s = storage();
    siteLiveAuthReturn(loc, s, 1000);
    expect(readSiteLiveInvitation(id, "", s, 901001)).toBe("");
    siteLiveAuthReturn(loc, s, 1000);
    clearSiteLiveInvitation(id, s);
    expect(readSiteLiveInvitation(id, "", s, 1001)).toBe("");
  });
  it("does not leak when browser storage is unavailable", () => {
    const s = {
      getItem() {
        throw Error("blocked");
      },
      setItem() {
        throw Error("blocked");
      },
      removeItem() {
        throw Error("blocked");
      },
    };
    expect(siteLiveAuthReturn(loc, s)).not.toContain(token);
    expect(readSiteLiveInvitation(id, "", s)).toBe("");
    expect(readSiteLiveInvitation(id, loc.hash, s)).toBe(token);
  });
  it("rejects malformed invitation tokens", () => {
    const s = storage();
    siteLiveAuthReturn({ ...loc, hash: "#invite=invalid" }, s);
    expect(readSiteLiveInvitation(id, "#invite=invalid", s)).toBe("");
  });
  it("preserves unrelated authentication return paths", () => {
    expect(
      siteLiveAuthReturn({
        pathname: "/inventory",
        search: "?q=test",
        hash: "#section",
      })
    ).toBe("/inventory?q=test#section");
  });
});
