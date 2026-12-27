import { downloadRows } from '@/finance/reportTools.mjs';
import { useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { FileSpreadsheet, FileText } from 'lucide-react';

interface ExportProps {
  ledgerData: any[];
  journalData: any[];
  expensesData: any[];
  summary: any;
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  // Spreadsheet applications treat these prefixes as formulas. Prefixing an
  // apostrophe keeps exported tenant data inert when the CSV is opened.
  const inert = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
  return `"${inert.replace(/"/g, '""')}"`;
}

function exportToSpreadsheetCsv(ledgerData: any[], journalData: any[], expensesData: any[], summary: any) {
    const ledgerRows = [
      ['رقم القيد', 'التاريخ', 'الحساب', 'مدين', 'دائن', 'البيان'],
      ...(ledgerData ?? []).map((r: any) => [
        r.entry_number, r.date, r.account_name,
        Number(r.debit) || 0, Number(r.credit) || 0, r.entry_desc
      ])
    ];
    const journalRows = [
      ['رقم القيد', 'التاريخ', 'البيان', 'المرجع', 'الحالة', 'إجمالي المدين', 'إجمالي الدائن'],
      ...(journalData ?? []).map((r: any) => [
        r.entry_number, r.date, r.description, r.reference ?? '',
        r.status === 'posted' ? 'مرحّل' : 'مسودة',
        Number(r.total_debit) || 0, Number(r.total_credit) || 0
      ])
    ];
    const expRows = [
      ['الفئة', 'النوع', 'المبلغ', 'البيان', 'المورد', 'التاريخ', 'الحالة'],
      ...(expensesData ?? []).map((r: any) => [
        r.category_name, r.type === 'inventory' ? 'مخزون' : r.type === 'admin' ? 'إداري' : 'تشغيلي',
        Number(r.amount) || 0, r.description, r.vendor ?? '', r.date,
        r.status === 'approved' ? 'معتمد' : 'معلق'
      ])
    ];
    const summaryRows = [
      ['البيان', 'القيمة (ر.س)'],
      ['إجمالي الإيرادات', summary?.totalRevenue ?? 0],
      ['إجمالي المصروفات', summary?.totalExpenses ?? 0],
      ['صافي الربح', summary?.netProfit ?? 0],
      ['إجمالي الأصول', summary?.totalAssets ?? 0],
      ['إجمالي الالتزامات', summary?.totalLiabilities ?? 0],
      ['قيود معلقة', summary?.pendingEntries ?? 0],
    ];
    const sections: unknown[][] = [
      ['دفتر الأستاذ'],
      ...ledgerRows,
      [],
      ['القيود اليومية'],
      ...journalRows,
      [],
      ['المصروفات'],
      ...expRows,
      [],
      ['الملخص المالي'],
      ...summaryRows,
    ];
    saveCsv([['معاينة محدودة من الشاشة، لا تمثل كامل الفترة'], ...sections], 'HRB_preview');
}

function saveCsv(sections: unknown[][], name: string) {
    const csv = sections.map(row => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type LedgerReport = {
  from: string;
  to: string;
  lines: Array<{
    entry_number: string; date: string; account_name: string;
    debit: string; credit: string; entry_desc: string;
  }>;
};

function ledgerTable(report: LedgerReport): string[][] {
  return [
    ['رقم القيد', 'التاريخ', 'الحساب', 'مدين', 'دائن', 'البيان'],
    ...report.lines.map(line => [
      line.entry_number, line.date, line.account_name, line.debit, line.credit, line.entry_desc,
    ]),
  ];
}

function printLedger(report: LedgerReport): boolean {
  const page = window.open('', '_blank');
  if (!page) return false;
  page.opener = null;
  const doc = page.document;
  doc.documentElement.lang = 'ar';
  doc.documentElement.dir = 'rtl';
  doc.title = `دفتر الأستاذ من ${report.from} إلى ${report.to}`;
  const style = doc.createElement('style');
  style.textContent = `
    @page { size: A4 landscape; margin: 12mm; }
    body { font: 12px/1.6 Tahoma, Arial, sans-serif; color: #172554; }
    table { border-collapse: collapse; width: 100%; }
    tr { break-inside: avoid; }
    thead { display: table-header-group; }
    td, th { text-align: right; padding: 5px; border: 1px solid #cbd5e1; overflow-wrap: anywhere; }
    th { background: #eff6ff; }
    td:nth-child(2), td:nth-child(4), td:nth-child(5) { direction: ltr; white-space: nowrap; }
    @media print { button { display: none; } }
  `;
  doc.head.append(style);
  const title = doc.createElement('h1');
  title.textContent = doc.title;
  const print = doc.createElement('button');
  print.textContent = 'طباعة أو حفظ PDF';
  print.onclick = () => page.print();
  const table = doc.createElement('table');
  const [headers, ...data] = ledgerTable(report);
  const head = table.createTHead().insertRow();
  for (const label of headers) {
    const cell = doc.createElement('th');
    cell.textContent = label;
    head.append(cell);
  }
  const body = table.createTBody();
  for (const values of data) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  doc.body.replaceChildren(title, `القيود المرحلة، عدد السطور ${report.lines.length} · `, print, table);
  page.focus();
  page.print();
  return true;
}

function riyadhToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Riyadh' }).format(new Date());
}

export function ExportButtons({ ledgerData, journalData, expensesData, summary }: ExportProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef(0);
  const utils = trpc.useUtils();
  const [to, setTo] = useState(riyadhToday);
  const [from, setFrom] = useState(() => to.slice(0, 8) + '01');
  const [report, setReport] = useState<LedgerReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function clear() {
    request.current++;
    setReport(null);
    setError('');
    setBusy(false);
  }
  async function prepare() {
    const id = ++request.current;
    setError('');
    setBusy(true);
    setReport(null);
    try {
      const data = await utils.client.accounting.ledgerForExport.query({ from, to });
      if (request.current !== id) return;
      if (!data.lines.length) setError('لا توجد حركات مرحّلة في هذه الفترة.');
      else setReport(data);
    } catch (cause) {
      if (request.current === id) setError(cause instanceof Error ? cause.message : 'تعذر تجهيز الدفتر.');
    } finally {
      if (request.current === id) setBusy(false);
    }
  }
  const button = 'rounded-xl bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50';
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-800">
        <FileSpreadsheet className="h-4 w-4" /> تصدير الدفتر
      </button>
      <dialog dir="rtl" aria-label="تصدير دفتر الأستاذ" ref={dialog} onClose={clear} className="m-auto w-[94vw] max-w-md rounded-2xl p-5 text-gray-900 shadow-xl backdrop:bg-slate-900/50">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold">دفتر الأستاذ للفترة المحددة</h2>
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg border px-3 py-2">إغلاق</button>
        </div>
        <p className="mb-3 text-sm">يشمل كل السطور المرحّلة خلال 366 يومًا بحد أقصى 10,000 سطر. عند تجاوز الحد اختر فترة أقصر.</p>
        <form className="space-y-3" onSubmit={event => { event.preventDefault(); void prepare(); }}>
          <div className="grid grid-cols-2 gap-2">
            <label>من<input required type="date" className="block w-full rounded-lg border p-2" value={from} max={to || undefined} onChange={e => { clear(); setFrom(e.target.value); }} /></label>
            <label>إلى<input required type="date" className="block w-full rounded-lg border p-2" value={to} min={from || undefined} onChange={e => { clear(); setTo(e.target.value); }} /></label>
          </div>
          <button type="submit" disabled={busy || !from || !to || from > to} className={button}>{busy ? 'جارٍ التحميل…' : 'تجهيز الدفتر'}</button>
        </form>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        {report && <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="status" className="w-full">عدد السطور {report.lines.length}</p>
          <button type="button" className={button} onClick={() => {
            try { downloadRows(`HRB_ledger_${report.from}_${report.to}`, ledgerTable(report)); }
            catch { setError('تعذر إنشاء ملف Excel.'); }
          }}>تنزيل Excel</button>
          <button type="button" className={button} onClick={() => saveCsv(ledgerTable(report), `HRB_ledger_${report.from}_${report.to}`)}>تنزيل CSV</button>
          <button type="button" className={button} onClick={() => {
            if (!printLedger(report)) setError('اسمح بفتح نافذة الطباعة ثم أعد المحاولة.');
          }}>طباعة أو حفظ PDF</button>
        </div>}
        <button type="button" className="mt-5 border-t pt-3 text-xs text-gray-600 underline"
          onClick={() => exportToSpreadsheetCsv(ledgerData, journalData, expensesData, summary)}>
          تنزيل معاينة الشاشة المحدودة مع المصروفات والملخص بصيغة CSV
        </button>
      </dialog>
    </>
  );
}
