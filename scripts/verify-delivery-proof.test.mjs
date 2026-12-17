import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { MAX_PROOF_BYTES, evidenceRef, parseDeliveryImage, persistDeliveryImage, readDeliveryImage } from "../server/routers/deliveryProof.ts";

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const image = parseDeliveryImage(png, "image/png");
function fixture() {
  const store = {
    async storagePut(key, bytes, mime) {
      this.key = key.replace(".png", "_0a1bcdef.png");
      this.file = Buffer.from(bytes);
      this.type = mime;
      return { key: this.key, url: "unused" };
    },
    async verifyStoredObject({ key, expectedContentType, expectedSize, sizeToleranceBytes }) {
      assert.equal(key, this.key);
      assert.equal(expectedContentType, this.type);
      assert.equal(expectedSize, this.file.length);
      assert.equal(sizeToleranceBytes, 0);
      return { size: this.file.length, contentType: this.type };
    },
    async getStoredObjectBuffer(key) { assert.equal(key, this.key); return this.file; },
  };
  return store;
}
test("computes real image digest and scopes receipt to shipment", () => {
  assert.equal(image.digest, createHash("sha256").update(Buffer.from(png, "base64")).digest("hex"));
  assert.notEqual(evidenceRef(1, image.digest), evidenceRef(2, image.digest));
});
test("rejects empty, URL, manual ID, bad encoding, incompatible type and over-limit payload", () => {
  for (const v of ["", "https://invalid.example/photo.png", "1234", "%%%%", png + " ", "YQ==", "A".repeat(MAX_PROOF_BYTES * 2)]) {
    assert.equal(parseDeliveryImage(v, "image/png"), null);
  }
  assert.equal(parseDeliveryImage(png, "image/jpeg"), null);
});
test("issues an opaque private server key then verifies metadata and bytes twice", async () => {
  const store = fixture();
  const record = await persistDeliveryImage(store, "tenant-A", 9, image);
  assert.match(record.key, /^tenants\/tenant-A\/delivery-proof\/9\//);
  assert.equal(record.url, undefined);
  const found = await readDeliveryImage(store, "tenant-A", 9, image.digest, record);
  assert.equal(found.bytes.toString("base64"), png);
});
test("tenant and shipment mismatch or arbitrary key blocked before storage access", async () => {
  const record = await persistDeliveryImage(fixture(), "tenant-A", 9, image);
  let calls = 0;
  const guard = { verifyStoredObject() { calls++; } };
  for (const [tenant, id, ref] of [["tenant-B", 9, record], ["tenant-A", 99, record],
      ["tenant-A", 9, { ...record, key: "https://invalid.example/path" }],
      ["tenant-A", 9, { ...record, key: "tenants/tenant-A/delivery-proof/9/../x" }],
      ["tenant-A", 9, { ...record, protocol: "manual" }]]) {
    await assert.rejects(readDeliveryImage(guard, tenant, id, image.digest, ref), /INVALID_PROOF_RECORD/);
  }
  assert.equal(calls, 0);
});
test("one-byte replacement fails readback even at equal size", async () => {
  const store = fixture();
  const record = await persistDeliveryImage(store, "tenant-A", 9, image);
  store.file[22] ^= 1;
  await assert.rejects(readDeliveryImage(store, "tenant-A", 9, image.digest, record), /CONTENT_MISMATCH/);
});
test("missing, altered or absent object metadata rejects confirmation", async () => {
  for (const head of [{ size: null, contentType: "image/png" }, { size: image.bytes.length + 1, contentType: "image/png" },
      { size: image.bytes.length, contentType: null }, { size: image.bytes.length, contentType: "text/html" }]) {
    const store = fixture();
    store.verifyStoredObject = async () => head;
    await assert.rejects(persistDeliveryImage(store, "tenant-A", 9, image), /METADATA_MISMATCH/);
  }
});
test("wrong returned storage namespace and missing file both reject the upload", async () => {
  const store = fixture();
  store.storagePut = async () => ({ key: "tenants/tenant-B/file.jpg" });
  await assert.rejects(persistDeliveryImage(store, "tenant-A", 9, image), /KEY_MISMATCH/);
  const offline = fixture();
  offline.getStoredObjectBuffer = async () => { throw new Error("offline"); };
  await assert.rejects(persistDeliveryImage(offline, "tenant-A", 9, image), /offline/);
});
test("malformed PNG chunks and JPEG framing cannot be confirmed", () => {
  const pngBytes = Buffer.from(png, "base64");
  pngBytes[48] ^= 1;
  assert.equal(parseDeliveryImage(pngBytes.toString("base64"), "image/png"), null);
  const fake = Buffer.concat([Buffer.from([255,216,255,218]), Buffer.alloc(40), Buffer.from([255,217])]);
  assert.equal(parseDeliveryImage(fake.toString("base64"), "image/jpeg"), null);
});
