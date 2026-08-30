import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encodeQrMatrix, renderQrSvg } from "./qrSvg";

describe("HRB private QR encoder", () => {
  it("matches the independent QR v5-M mask-0 golden matrix", () => {
    const payload = "https://hrb.it.com/a/act_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi0123";
    const matrix = encodeQrMatrix(payload);
    const serialized = matrix
      .map((row) => row.map((module) => (module ? "1" : "0")).join(""))
      .join("\n");
    const digest = createHash("sha256").update(serialized, "utf8").digest("hex");

    expect(matrix).toHaveLength(37);
    expect(matrix.every((row) => row.length === 37)).toBe(true);
    expect(digest).toBe("ae58f6c4e13112f728ac5019be8352d49bba2993f7dfc6d0f13847f5869d8e1b");
  });

  it("renders a self-contained SVG with the required quiet zone", () => {
    const svg = renderQrSvg("https://hrb.it.com/a/act_0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef");
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('fill="#fff"');
    expect(svg).toContain('fill="#000"');
    expect(svg).not.toContain("http://api.");
    expect(svg).not.toContain("<script");
  });

  it("rejects payloads that exceed the fixed version-5 capacity", () => {
    expect(() => encodeQrMatrix(`https://hrb.it.com/a/${"x".repeat(100)}`)).toThrow("QR_PAYLOAD_TOO_LARGE");
  });
});
