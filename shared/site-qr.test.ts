import { describe, expect, it } from "vitest";
import QRCode from "qrcode";
import { classifySiteQr } from "./site-qr";
import { decodeQrPixels } from "../client/src/lib/qrDecode";
const id = "11111111-1111-4111-8111-111111111111",
  token = "a".repeat(64);
const valid = `https://hrb.it.com/monitoring/connect?id=${id}#invite=${token}`;
describe("site QR classification is not authorization", () => {
  it("accepts only the canonical HRB invitation shape", () =>
    expect(classifySiteQr(valid)).toEqual({
      kind: "HRB_INVITATION",
      path: `/monitoring/connect?id=${id}#invite=${token}`,
    }));
  it.each([
    valid.replace("hrb.it.com", "hrb.it.com.evil.test"),
    valid.replace("https:", "http:"),
    valid.replace("https:", "javascript:"),
    valid.replace("hrb.it.com", "user@hrb.it.com"),
    valid.replace("hrb.it.com", "hrb.it.com:444"),
    valid.replace("connect?", "connect/?"),
    valid.replace("#invite", `&id=${id}#invite`),
    valid + "&extra=1",
    valid.replace("#invite=", `&next=https://evil.test#invite=`),
    valid.replace("#invite=", "?invite="),
    valid.replace(token, "b".repeat(63)),
    valid.replace(id, "not-a-uuid"),
    valid.replace("/monitoring/connect", "/admin"),
    "//hrb.it.com/monitoring/connect",
    valid + "\n",
    valid + "\\",
    "x".repeat(4097),
    "",
  ])(
    "rejects unsafe or ambiguous content without an actionable path %#",
    raw => {
      const result = classifySiteQr(raw);
      expect(result.kind).not.toBe("HRB_INVITATION");
      expect(result).not.toHaveProperty("path");
      expect(JSON.stringify(result)).not.toContain(token);
    }
  );
  it("recognizes vendor domain but discards the payload", () =>
    expect(
      classifySiteQr("https://www.hik-connect.com/share?secret=synthetic-only")
    ).toEqual({ kind: "HIK_CONNECT" }));
  it("does not trust a vendor-looking substring", () =>
    expect(classifySiteQr("https://hik-connect.com.evil.test/share")).toEqual({
      kind: "UNSUPPORTED",
    }));
  it("never interprets JSON, shell or raw device serial as an instruction", () => {
    for (const value of [
      '{"command":"connect","token":"synthetic"}',
      "Q12345678",
      "rm -rf /",
    ]) {
      expect(classifySiteQr(value)).toEqual({ kind: "UNSUPPORTED" });
    }
  });
});
describe("native-independent local QR decoding", () => {
  it.each([
    valid,
    "https://www.hik-connect.com/share?code=synthetic-expiring-only",
  ])("decodes actual generated pixels %#", async text => {
    const code = QRCode.create(text, { errorCorrectionLevel: "M" }),
      scale = 5,
      margin = 4,
      width = (code.modules.size + 2 * margin) * scale;
    const pixels = new Uint8ClampedArray(width * width * 4);
    pixels.fill(255);
    for (let row = 0; row < code.modules.size; row++)
      for (let col = 0; col < code.modules.size; col++)
        if (code.modules.get(row, col))
          for (let y = 0; y < scale; y++)
            for (let x = 0; x < scale; x++) {
              const index =
                (((row + margin) * scale + y) * width +
                  (col + margin) * scale +
                  x) *
                4;
              pixels[index] = pixels[index + 1] = pixels[index + 2] = 0;
            }
    expect(await decodeQrPixels(pixels, width, width)).toBe(text);
  });
  it("rejects oversized or inconsistent image input", async () => {
    expect(
      await decodeQrPixels(new Uint8ClampedArray(4), 20000, 20000)
    ).toBeNull();
    expect(await decodeQrPixels(new Uint8ClampedArray(3), 1, 1)).toBeNull();
  });
});
