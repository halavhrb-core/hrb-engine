// Local review only. A device share never becomes a chat upload or a delivery receipt.
const formats = [
  ["image", /^(jpe?g|png|webp|gif|avif|heic|heif)$/, /^image\/(jpe?g|png|webp|gif|avif|heic|heif)$/, 8],
  ["video", /^(mp4|m4v|mov|webm)$/, /^video\/(mp4|x-m4v|quicktime|webm)$/, 100],
  ["pdf", /^pdf$/, /^application\/pdf$/, 5],
  ["text", /^(txt|csv|md)$/, /^(text\/(plain|csv|markdown)|application\/vnd.ms-excel)$/, 1],
] as const;

export function reviewInfo(file: Pick<File, "name" | "type" | "size">) {
  const type = file.type.toLowerCase();
  const ext = /\.([a-z\d]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  const format = formats.find(([, extension, mime]) =>
    (ext ? extension.test(ext) : !file.name.includes(".") && mime.test(type)) &&
    (!type || type === "application/octet-stream" || mime.test(type)));
  if (!format || /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(file.name))
    return { kind: null, invalid: "اختر صورة أو فيديو MP4 أو MOV أو WebM أو ملف PDF أو TXT أو CSV أو MD." };
  const [kind, , , limit] = format;
  const invalid = !file.size ? "الملف فارغ. اختر ملفًا آخر."
    : file.size > limit * 1024 * 1024 ? `الحد الأقصى لهذا الملف ${limit.toLocaleString("ar-SA")} م.ب.` : "";
  return { kind, invalid };
}

export type PhotoEdit = { turns: number; flip: boolean; square: boolean };
export const original: PhotoEdit = { turns: 0, flip: false, square: false };

// Limit the output buffer on mobile, even for a highly compressed source.
export function photoBounds(w: number, h: number, edit: PhotoEdit) {
  if (![w, h].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error("INVALID_IMAGE");
  const sw = edit.square ? Math.min(w, h) : w;
  const sh = edit.square ? Math.min(w, h) : h;
  const scale = Math.min(1, 4096 / Math.max(sw, sh), Math.sqrt(8_000_000 / (sw * sh)));
  const dw = Math.max(1, Math.floor(sw * scale));
  const dh = Math.max(1, Math.floor(sh * scale));
  return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh, dw, dh,
    width: edit.turns % 2 ? dh : dw, height: edit.turns % 2 ? dw : dh };
}

export function drawPhoto(source: HTMLImageElement, edit: PhotoEdit) {
  const b = photoBounds(source.naturalWidth, source.naturalHeight, edit);
  const canvas = document.createElement("canvas");
  canvas.width = b.width;
  canvas.height = b.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CANVAS_UNAVAILABLE");
  ctx.translate(b.width / 2, b.height / 2);
  ctx.scale(edit.flip ? -1 : 1, 1);
  ctx.rotate(edit.turns * Math.PI / 2);
  ctx.drawImage(source, b.sx, b.sy, b.sw, b.sh, -b.dw / 2, -b.dh / 2, b.dw, b.dh);
  return canvas;
}

export function canShareFile(file: File, device: Pick<Navigator, "share" | "canShare">) {
  try {
    return !reviewInfo(file).invalid && typeof device.share === "function" &&
      typeof device.canShare === "function" && device.canShare({ files: [file] });
  } catch {
    return false;
  }
}
