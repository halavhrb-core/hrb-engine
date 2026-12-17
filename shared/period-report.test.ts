import { test } from "vitest";
import assert from "node:assert/strict";
import {
  REPORTS, REPORT_KINDS, canReadReport, isMatchingReport,
  reportDates, type PeriodReport,
} from "./period-report";
import { drawReport, reportRows, reportWorkbook } from "../client/src/lib/reportDownload";

const report: PeriodReport = {
  tenantId: "TEST-A", kind: "financial", period: "month", generatedAt: "2026-12-15T01:00:00Z",
  dateFrom: "2026-12-01", dateTo: "2026-12-15",
  metrics: [{ label: "النتيجة الأولية", value: -25.75 }],
};

test("uses Riyadh midnight even if host is not in Saudi Arabia", () => {
  assert.deepEqual(reportDates("month", new Date("2026-11-30T21:00:00Z")),
    { dateFrom: "2026-12-01", dateTo: "2026-12-01" });
  assert.deepEqual(reportDates("month", new Date("2026-11-30T20:59:59Z")),
    { dateFrom: "2026-11-01", dateTo: "2026-11-30" });
});

test("Sunday week boundary, leap date, quarter and year rollovers", () => {
  assert.equal(reportDates("week", new Date("2026-12-12T21:00:00Z")).dateFrom, "2026-12-13");
  assert.equal(reportDates("week", new Date("2026-12-12T20:59:59Z")).dateFrom, "2026-12-06");
  assert.equal(reportDates("month", new Date("2024-02-29T12:00:00Z")).dateTo, "2024-02-29");
  assert.equal(reportDates("quarter", new Date("2026-05-31T12:00:00Z")).dateFrom, "2026-04-01");
  assert.equal(reportDates("year", new Date("2026-12-31T21:00:00Z")).dateFrom, "2027-01-01");
});

for (const kind of REPORT_KINDS) {
  test(kind + " requires the reports module, domain module and both permissions", () => {
    const { module, permission } = REPORTS[kind];
    const modules = ["reports", module];
    const grants = ["reports", permission];
    assert.equal(canReadReport(kind, modules, grants), true);
    assert.equal(canReadReport(kind, [module], grants), false);
    assert.equal(canReadReport(kind, ["reports"], grants), false);
    assert.equal(canReadReport(kind, modules, [permission]), false);
    assert.equal(canReadReport(kind, modules, ["reports"]), false);
  });
}

test("rejects cross-tenant and stale type or interval results", () => {
  assert.ok(isMatchingReport(report, "financial", "month", "TEST-A"));
  assert.equal(isMatchingReport(report, "financial", "month", "TEST-B"), false);
  assert.equal(isMatchingReport(report, "financial", "year", "TEST-A"), false);
  assert.equal(isMatchingReport(report, "inventory", "month", "TEST-A"), false);
  assert.equal(isMatchingReport(undefined, "financial", "month", "TEST-A"), false);
});

test("rejects empty data and nonfinite values instead of exporting zeroes", () => {
  assert.throws(() => reportRows({ ...report, metrics: [] }, "", ""));
  assert.throws(() => reportRows({ ...report, metrics: [{ label: "x", value: NaN }] }, "", ""));
});

test("Excel document contains inline strings and numeric amounts, never formulas", () => {
  const rows = reportRows(report, "=1+1", "<x>&");
  const buffer = reportWorkbook(rows);
  const text = new TextDecoder().decode(buffer);
  assert.equal(new DataView(buffer).getUint32(0, true), 0x04034b50);
  assert.equal(new DataView(buffer).getUint32(buffer.byteLength - 22, true), 0x06054b50);
  assert.ok(text.includes("xl/worksheets/sheet1.xml"));
  assert.ok(text.includes("<t>=1+1</t>"));
  assert.ok(text.includes("&lt;x&gt;&amp;"));
  assert.ok(text.includes("<v>-25.75</v>"));
  assert.ok(!text.includes("<f>"));
});

test("Arabic PDF drawing includes every row in Excel, without clipping the sheet", () => {
  const rows = reportRows(report, "التقرير المالي", "ملخص");
  const labels: string[] = [];
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({
      fillRect: () => {},
      fillText: (label: string, _x: number, y: number) => {
        assert.ok(y > 0 && y < canvas.height);
        labels.push(label);
      },
    }),
  };
  drawReport(canvas as unknown as HTMLCanvasElement, rows);
  for (const value of rows.flat()) assert.ok(labels.includes(String(value)));
});

test("the week and month of one Riyadh snapshot carry different verified dates into both formats", () => {
  const snapshot = { ...report, generatedAt: "2026-12-16T21:10:00.000Z", dateTo: "2026-12-17" };
  for (const [period, dateFrom] of [["month", "2026-12-01"], ["week", "2026-12-13"]] as const) {
    const data = { ...snapshot, period, dateFrom };
    assert.ok(isMatchingReport(data, "financial", period, "TEST-A"));
    const rows = reportRows(data, "التقرير المالي", "ملخص");
    assert.deepEqual(rows.slice(2, 4), [["من", dateFrom], ["إلى", "2026-12-17"]]);
    const excel = new TextDecoder().decode(reportWorkbook(rows));
    assert.ok(excel.includes(`<t>${dateFrom}</t>`));
    const cells: string[] = [];
    drawReport({ getContext: () => ({
      fillRect: () => {}, fillText: (text: string) => cells.push(text),
    }) } as unknown as HTMLCanvasElement, rows);
    assert.ok(cells.includes(dateFrom) && cells.includes("2026-12-17"));
  }
});

test("rejects wrong interval under a correct period name or malformed payload before export", () => {
  for (const mismatch of [
    { dateFrom: "2026-12-13" }, { dateTo: "2026-12-16" }, { generatedAt: "invalid" },
    { generatedAt: "2026-02-30T00:00:00Z" }, { generatedAt: "2026-12-15T01:00:00" },
    { metrics: null }, { metrics: [null] }, { metrics: [{ label: "", value: 1 }] },
  ]) {
    const data = { ...report, ...mismatch } as PeriodReport;
    assert.equal(isMatchingReport(data, "financial", "month", "TEST-A"), false);
    assert.throws(() => reportRows(data, "التقرير المالي", "ملخص"), /REPORT_UNAVAILABLE/);
  }
  assert.ok(isMatchingReport({ ...report, metrics: [] }, "financial", "month", "TEST-A"));
});
