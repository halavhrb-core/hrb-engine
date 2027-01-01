import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canShareFile, original, photoBounds, reviewInfo } from "../../client/src/components/eliasMedia.ts";

const MiB = 1024 * 1024;

test("photo, document, text and video review has a bounded local limit per format", () => {
  for (const [name, type, kind, limit] of [
    ["photo.jpg", "image/jpeg", "image", 8],
    ["photo.HEIC", "", "image", 8],
    ["photo.png", "image/png", "image", 8],
    ["film.mov", "video/quicktime", "video", 100],
    ["film.MP4", "video/mp4", "video", 100],
    ["film.webm", "video/webm", "video", 100],
    ["receipt.pdf", "application/pdf", "pdf", 5],
    ["notes.txt", "text/plain", "text", 1],
    ["table.csv", "application/vnd.ms-excel", "text", 1],
    ["notes.md", "text/markdown", "text", 1],
  ]) {
    const file = { name, type, size: limit * MiB };
    assert.deepEqual(reviewInfo(file), { kind, invalid: "" });
    assert.ok(reviewInfo({ ...file, size: file.size + 1 }).invalid);
    assert.ok(reviewInfo({ ...file, size: 0 }).invalid);
  }
});

test("misleading types, direction overrides and unsupported files cannot be shared", () => {
  for (const [name, type] of [
    ["video.mp4", "text/html"], ["a.exe", "image/jpeg"], ["a.svg", "image/svg+xml"],
    ["document.pdf", "application/javascript"], ["hidden\u202ejpg.mp4", "video/mp4"],
  ]) {
    const file = { name, type, size: 42 };
    assert.ok(reviewInfo(file).invalid);
    assert.equal(canShareFile(file, { share() {}, canShare: () => true }), false);
  }
});

test("share availability never starts an automatic transfer or invents a capability", () => {
  const file = new File(["مَدار"], "notes.txt", { type: "text/plain" });
  let sent = false;
  const device = { share() { sent = true; }, canShare({ files }) { return files[0] === file && files.length === 1; } };
  assert.equal(canShareFile(file, device), true);
  assert.equal(canShareFile(file, {}), false);
  assert.equal(canShareFile(file, { ...device, canShare() { throw new Error(); } }), false);
  assert.equal(sent, false);
});

test("quarter-turn keeps aspect ratio; center crop and reset are nondestructive", () => {
  const normal = photoBounds(400, 300, original);
  assert.equal(normal.width, 400);
  assert.equal(normal.height, 300);
  const turned = photoBounds(400, 300, { ...original, turns: 1 });
  assert.equal(turned.width, 300);
  assert.equal(turned.height, 400);
  const square = photoBounds(400, 300, { ...original, square: true });
  assert.deepEqual([square.sx, square.sy, square.sw, square.sh], [50, 0, 300, 300]);
  assert.deepEqual(photoBounds(400, 300, original), normal);
});

test("mobile editor caps its output surface and rejects invalid dimensions", () => {
  for (const [w, h] of [[3840, 2160], [9000, 6000], [12000, 1], [1, 12000]]) {
    const { width, height } = photoBounds(w, h, original);
    assert.ok(width > 0 && width <= 4096 && height > 0 && height <= 4096);
    assert.ok(width * height <= 8000000);
  }
  assert.throws(() => photoBounds(0, 10, original));
  assert.throws(() => photoBounds(100, NaN, original));
});

test("tenant picker is isolated from owner actions; video is muted and never auto-plays", () => {
  const read = file => readFileSync(new URL("../../client/src/components/" + file, import.meta.url), "utf8");
  const picker = read("EliasMediaPicker.tsx");
  const attachment = read("EliasAttachment.tsx");
  const editor = read("EliasPhotoTools.tsx");
  assert.doesNotMatch(picker, /EliasActions|EliasToolsContext|owner\/chat|ownerExecution/);
  assert.match(attachment, /<video[^>]+muted/);
  assert.doesNotMatch(attachment, /autoPlay/);
  assert.match(editor, /URL\.revokeObjectURL\(url\)/);
  assert.match(editor, /onClick=\{share\}/);
  assert.match(editor, /navigator\.share\(\{ files: \[file\] \}\)/);
  assert.match(editor, /download=\{file\.name\} href=\{source\.src\}/);
  assert.match(editor, /download=\{copy\.file\.name\}/);
  assert.doesNotMatch([picker, attachment, editor, read("eliasMedia.ts")].join("\n"),
    /fetch\(|sendBeacon|localStorage|sessionStorage|FormData|postMessage\(|data:video|readAsDataURL/);
});
