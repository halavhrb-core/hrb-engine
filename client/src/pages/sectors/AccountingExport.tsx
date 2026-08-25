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
  const inert = /^[=+\-@]/.test(text) ? `'${text}` : text;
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
    const csv = sections.map(row => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `HRB_Financial_Report_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
}

function exportToPDF(ledgerData: any[], journalData: any[], summary: any) {
  import('jspdf').then(async ({ default: jsPDF }) => {
    const { default: autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    // العنوان
    doc.setFontSize(18);
    doc.setTextColor(30, 64, 175);
    doc.text('HRB Engine - التقرير المالي', 148, 15, { align: 'center' });
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`تاريخ الإصدار: ${new Date().toLocaleDateString('ar-SA')}`, 148, 22, { align: 'center' });

    // الملخص المالي
    doc.setFontSize(13);
    doc.setTextColor(0);
    doc.text('الملخص المالي', 270, 32, { align: 'right' });
    autoTable(doc, {
      startY: 35,
      head: [['البيان', 'القيمة (ر.س)']],
      body: [
        ['إجمالي الإيرادات', (summary?.totalRevenue ?? 0).toLocaleString()],
        ['إجمالي المصروفات', (summary?.totalExpenses ?? 0).toLocaleString()],
        ['صافي الربح', (summary?.netProfit ?? 0).toLocaleString()],
        ['إجمالي الأصول', (summary?.totalAssets ?? 0).toLocaleString()],
        ['إجمالي الالتزامات', (summary?.totalLiabilities ?? 0).toLocaleString()],
      ],
      styles: { halign: 'right', fontSize: 10 },
      headStyles: { fillColor: [30, 64, 175] },
      theme: 'striped',
    });

    // دفتر الأستاذ
    const finalY = (doc as any).lastAutoTable?.finalY ?? 80;
    doc.setFontSize(13);
    doc.text('دفتر الأستاذ', 270, finalY + 10, { align: 'right' });
    autoTable(doc, {
      startY: finalY + 13,
      head: [['رقم القيد', 'التاريخ', 'الحساب', 'مدين', 'دائن', 'البيان']],
      body: (ledgerData ?? []).slice(0, 30).map((r: any) => [
        r.entry_number, r.date, r.account_name,
        (Number(r.debit) || 0).toLocaleString(),
        (Number(r.credit) || 0).toLocaleString(),
        r.entry_desc
      ]),
      styles: { halign: 'right', fontSize: 9 },
      headStyles: { fillColor: [79, 70, 229] },
      theme: 'striped',
    });

    doc.save(`HRB_Ledger_${new Date().toISOString().split('T')[0]}.pdf`);
  });
}

export function ExportButtons({ ledgerData, journalData, expensesData, summary }: ExportProps) {
  return (
    <div className="flex gap-2 flex-wrap">
      <button
        onClick={() => exportToSpreadsheetCsv(ledgerData, journalData, expensesData, summary)}
        className="flex items-center gap-2 bg-green-600 text-white rounded-lg px-3 py-2 text-sm font-medium active:scale-95 transition-transform hover:bg-green-700"
      >
        <FileSpreadsheet className="w-4 h-4" />
        تصدير CSV آمن
      </button>
      <button
        onClick={() => exportToPDF(ledgerData, journalData, summary)}
        className="flex items-center gap-2 bg-red-600 text-white rounded-lg px-3 py-2 text-sm font-medium active:scale-95 transition-transform hover:bg-red-700"
      >
        <FileText className="w-4 h-4" />
        تصدير PDF
      </button>
    </div>
  );
}
