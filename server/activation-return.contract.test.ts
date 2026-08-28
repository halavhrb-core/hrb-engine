import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shared = readFileSync(new URL("../shared/const.ts", import.meta.url), "utf8");
const client = readFileSync(new URL("../client/src/const.ts", import.meta.url), "utf8");
const oauth = readFileSync(new URL("./_core/oauth.ts", import.meta.url), "utf8");
const password = readFileSync(new URL("./_core/passwordLoginRoutes.ts", import.meta.url), "utf8");
const operations = readFileSync(new URL("../client/src/pages/retail/RetailOperationsPage.tsx", import.meta.url), "utf8");

describe("retail activation login return", () => {
  it("allows only the exact HRB activation path and one bounded opaque token", () => {
    expect(shared).toContain("returnPath?: string");
    expect(shared).toContain('pathname !== "/activation"');
    expect(shared).toContain('/^[A-Za-z0-9_-]{32,256}$/');
    expect(shared).toContain('key !== "retailClosure"');
    expect(shared).toContain('return `/activation?retailClosure=${encodeURIComponent(token)}`');
    expect(shared).toContain('trimmed.startsWith("//")');
    expect(shared).toContain('trimmed.includes("://")');
  });

  it("carries the safe path inside the nonce-bound OAuth state and validates it again on callback", () => {
    expect(client).toContain("resolveSafePostLoginPath");
    expect(client).toContain("...(returnPath ? { returnPath } : {})");
    expect(oauth).toContain("constantTimeEqual(state.nonce, expectedNonce)");
    expect(oauth).toContain("postLoginReturnPath = resolveSafePostLoginPath(state.returnPath)");
    expect(oauth).toContain("finalPath = postLoginReturnPath ??");
    expect(oauth).toContain("ref.host === req.get(\"host\")");
    expect(oauth).not.toContain("req.body?.returnTo");
  });

  it("keeps password return same-host and exact-path without caller supplied open redirects", () => {
    expect(password).toContain('parsed.host !== host || parsed.pathname !== "/activation"');
    expect(password).toContain('/^[A-Za-z0-9_-]{32,256}$/');
    expect(password).not.toContain("req.body?.returnTo");
    expect(password).not.toContain("localStorage");
  });

  it("wires owner partner/developer controls into the canonical retail operations page", () => {
    expect(operations).toContain('import RetailPartnerAccessPanel from "./RetailPartnerAccessPanel"');
    expect(operations).toContain("{owner ? <RetailPartnerAccessPanel /> : null}");
    expect(operations).toContain("<RetailClosurePanel owner={owner} />");
  });
});