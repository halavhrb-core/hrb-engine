import { isMatchingReport, type PeriodReport } from "../../../shared/period-report";

type Cell = string | number;
type ReportRows = Array<[string, Cell]>;

export function reportRows(report: PeriodReport, title: string, description: string): ReportRows {
  if (!isMatchingReport(report, report.kind, report.period, report.tenantId) || !report.metrics.length) {
    throw new Error("REPORT_UNAVAILABLE");
  }
  return [
    ["التقرير", title],
    ["مرجع المؤسسة", report.tenantId],
    ["من", report.dateFrom],
    ["إلى", report.dateTo],
    ["وقت استخراج البيانات (UTC)", report.generatedAt],
    ["نطاق التقرير", description],
    ["المؤشر", "القيمة"],
    ...report.metrics.map(({ label, value }): [string, number] => [label, value]),
  ];
}

// The sheet has a fixed, small number of aggregate rows. Store the five
// OOXML parts uncompressed to avoid a new dependency or a third-party upload.
function zipParts(files: Record<string, string>): ArrayBuffer {
  const utf8 = new TextEncoder();
  const entries = Object.entries(files).map(([name, data]) => ({
    name: utf8.encode(name), bytes: utf8.encode(data), offset: 0, crc: 0,
  }));
  const result = new ArrayBuffer(22 + entries.reduce((n, e) => n + 76 + 2 * e.name.length + e.bytes.length, 0));
  const view = new DataView(result);
  let offset = 0;
  const u16 = (n: number) => { view.setUint16(offset, n, true); offset += 2; };
  const u32 = (n: number) => { view.setUint32(offset, n, true); offset += 4; };
  const append = (a: Uint8Array) => { new Uint8Array(result, offset, a.length).set(a); offset += a.length; };
  function header(e: typeof entries[number]) {
    u16(20); u16(0x800); u16(0); u16(0); u16(33);
    u32(e.crc); u32(e.bytes.length); u32(e.bytes.length); u16(e.name.length); u16(0);
  }
  for (const e of entries) {
    let crc = -1;
    for (const b of e.bytes) {
      crc ^= b;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    e.crc = crc ^ -1;
    e.offset = offset;
    u32(0x04034b50); header(e); append(e.name); append(e.bytes);
  }
  const directory = offset;
  for (const e of entries) {
    u32(0x02014b50); u16(20); header(e);
    u16(0); u16(0); u16(0); u32(0); u32(e.offset); append(e.name);
  }
  const directorySize = offset - directory;
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length);
  u32(directorySize); u32(directory); u16(0);
  return result;
}

export function reportWorkbook(rows: ReportRows): ArrayBuffer {
  const ns = "http://schemas.openxmlformats.org";
  const refs = ns + "/officeDocument/2006/relationships";
  const relationship = (type: string, path: string) =>
    `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${refs}/${type}" Target="${path}"/></Relationships>`;
  const encode = (s: string) => s.replace(/[^\u0020-\uD7FF\uE000-\uFFFD]/g, " ")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  // Explicit inline strings, never formulas. Numbers stay numeric for Excel.
  function cell(id: string, value: Cell) {
    if (typeof value === "string") return `<c r="${id}" t="inlineStr"><is><t>${encode(value)}</t></is></c>`;
    if (!Number.isFinite(value)) throw new Error("INVALID_REPORT_NUMBER");
    return `<c r="${id}"><v>${value}</v></c>`;
  }
  const data = rows.map(([label, value], i) =>
    `<row r="${i + 1}">${cell("A" + (i + 1), label)}${cell("B" + (i + 1), value)}</row>`).join("");
  return zipParts({
    "[Content_Types].xml": `<Types xmlns="${ns}/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    </Types>`,
    "_rels/.rels": relationship("officeDocument", "xl/workbook.xml"),
    "xl/workbook.xml": `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${refs}"><sheets><sheet name="HRB" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": relationship("worksheet", "worksheets/sheet1.xml"),
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${ns}/spreadsheetml/2006/main">
      <sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews>
      <cols><col min="1" max="1" width="42" customWidth="1"/><col min="2" max="2" width="95" customWidth="1"/></cols>
      <sheetData>${data}</sheetData></worksheet>`,
  });
}

// The default PDF fonts cannot shape Arabic. Render the bounded summary once
// with browser RTL support, with no external fonts or remote conversion.
export function drawReport(canvas: HTMLCanvasElement, rows: ReportRows) {
  canvas.width = 1654;
  canvas.height = 2339;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CANVAS_UNAVAILABLE");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#102e44";
  ctx.fillRect(0, 0, canvas.width, 275);
  ctx.font = "bold 58px Tahoma, DejaVu Sans, Arial, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText("HRB", 88, 166);
  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillText(String(rows[0][1]), 1566, 166, 1200);
  rows.forEach(([label, value], i) => {
    const y = 340 + i * 131;
    ctx.fillStyle = i === 6 ? "#006e64" : i % 2 ? "#edf5f6" : "#f7fafb";
    ctx.fillRect(80, y, 1494, 124);
    ctx.fillStyle = i === 6 ? "#ffffff" : "#102e44";
    ctx.font = "bold 36px Tahoma, DejaVu Sans, Arial, sans-serif";
    ctx.fillText(label, 1528, y + 76, 530);
    ctx.font = "36px Tahoma, DejaVu Sans, Arial, sans-serif";
    ctx.direction = (i >= 1 && i <= 4) || typeof value === "number" ? "ltr" : "rtl";
    ctx.fillText(String(value), 950, y + 76, 826);
    ctx.direction = "rtl";
  });
}

export async function downloadReport(report: PeriodReport, title: string, description: string, format: "pdf" | "xlsx", signal: AbortSignal) {
  if (signal.aborted) return;
  const rows = reportRows(report, title, description);
  const filename = `HRB-${report.kind}-${report.dateFrom}-${report.dateTo}.${format}`;
  if (format === "pdf") {
    const { default: JsPDF } = await import("jspdf");
    if (signal.aborted) return;
    const canvas = document.createElement("canvas");
    drawReport(canvas, rows);
    const pdf = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297, undefined, "FAST");
    pdf.save(filename);
    return;
  }
  const blob = new Blob([reportWorkbook(rows)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const anchor = document.createElement("a");
  const url = URL.createObjectURL(blob);
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
