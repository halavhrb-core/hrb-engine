import { printRows, downloadRows } from './reportTools.mjs';

const posFields = {
  date: 'تاريخ الوردية', branch: 'الفرع', shift: 'الوردية', reference: 'مرجع سجل الإقفال',
  gross: 'إجمالي المبيعات قبل الخصم', discount: 'الخصومات', returns: 'المرتجعات',
  cash: 'النقد المحصّل', deposited: 'صافي إيداع الشبكة', deferred: 'المبيعات الآجلة', fees: 'رسوم تسوية الشبكة',
  stock: 'مرجع المخزون (اختياري)', camera: 'مرجع الكاميرا (اختياري)',
};
const posAmounts = ['gross', 'discount', 'returns', 'cash', 'deposited', 'deferred', 'fees'];

function posMoney(n) {
  const a = Math.abs(n);
  return (n < 0 ? '-' : '') + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0');
}

export function comparePos(input) {
  const amounts = {};
  const rows = [['البيان', 'القيمة • المبالغ بالريال السعودي']];
  for (const [key, label] of Object.entries(posFields)) {
    const raw = input?.[key];
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text && (key === 'stock' || key === 'camera')) continue;
    if (!text || text.length > 120 || /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(text)) {
      throw new Error('تحقّق من حقل «' + label + '».');
    }
    if (key === 'date') {
      const d = new Date(text + 'T00:00:00Z');
      if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== text)
        throw new Error('تاريخ الوردية غير صالح.');
    }
    if (posAmounts.includes(key)) {
      const normalized = text.replace(/[٠-٩۰-۹]/g, x => String(x.charCodeAt(0) & 15)).replace(/٫/g, '.');
      // At most 12 integer digits keeps even the sum of all seven fields safe.
      const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(normalized);
      if (!match) throw new Error('أدخل «' + label + '» دون إشارة أو فواصل آلاف وبمنزلتين عشريتين كحد أقصى.');
      amounts[key] = Number(match[1] + (match[2] || '').padEnd(2, '0'));
      rows.push([label, posMoney(amounts[key])]);
    } else rows.push([label, text]);
  }
  const { gross, discount, returns, cash, deposited, deferred, fees } = amounts;
  if (discount > gross) throw new Error('الخصومات تتجاوز إجمالي المبيعات.');
  const net = gross - discount - returns;
  const accounted = cash + deposited + deferred + fees;
  const difference = net - accounted;
  const status = difference > 0 ? 'عجز يحتاج مراجعة' : difference < 0 ? 'زيادة تحتاج مراجعة' : 'متطابق حسابيًا';
  rows.push(['صافي المبيعات', posMoney(net)], ['إجمالي المبالغ المفسرة', posMoney(accounted)],
    ['الفرق', posMoney(difference)], ['نتيجة المراجعة اليدوية', status]);
  return { net, accounted, difference, status, rows };
}

export function mountPosComparison(host) {
  function append(parent, tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }
  const section = append(host, 'section');
  const details = append(section, 'details');
  const title = 'مطابقة إقفال الكاشير';
  append(details, 'summary', title);
  append(details, 'p', 'مراجعة يدوية محلية دون اتصال بالكاميرات أو المخزون أو ترحيل قيود. اكتب صفرًا لأي بند مالي لا ينطبق.');
  append(details, 'p', 'أدخل مبالغ الوردية نفسها بالريال. استخدم صافي إيداع الشبكة بعد الرسوم وأدخل الرسوم منفصلة حتى لا تُحسب مرتين.');
  const form = append(details, 'form');
  form.noValidate = true;
  form.autocomplete = 'off';
  const grid = append(form, 'div', '', 'mrgrid');
  const fields = {};
  for (const [key, label] of Object.entries(posFields)) {
    const field = append(grid, 'label', label);
    const input = append(field, 'input');
    fields[key] = input;
    input.style.width = '100%';
    input.maxLength = 120;
    input.required = key !== 'stock' && key !== 'camera';
    if (key === 'date') input.type = 'date';
    if (posAmounts.includes(key)) { input.inputMode = 'decimal'; input.dir = 'ltr'; }
  }
  const result = append(form, 'div');
  result.setAttribute('role', 'status');
  const controls = append(form, 'div', '', 'mrtools');
  controls.style.marginTop = '14px';
  append(controls, 'button', 'احسب الفرق', 'mrprimary').type = 'submit';
  const print = append(controls, 'button', 'طباعة أو حفظ PDF');
  const exportFile = append(controls, 'button', 'تنزيل Excel');
  print.type = exportFile.type = 'button';
  append(controls, 'button', 'مسح الإقفال').type = 'reset';
  let report;
  const clear = () => {
    report = null;
    print.disabled = exportFile.disabled = true;
    result.textContent = '';
    result.className = '';
  };
  clear();
  form.addEventListener('input', clear);
  form.addEventListener('reset', clear);
  form.addEventListener('submit', event => {
    event.preventDefault();
    clear();
    try {
      report = comparePos(Object.fromEntries(Object.entries(fields).map(([key, el]) => [key, el.value])));
      result.className = report.difference ? 'mrerror' : 'mrinfo';
      result.textContent = 'صافي المبيعات ' + posMoney(report.net) + ' ريال • المبالغ المفسرة ' + posMoney(report.accounted)
        + ' ريال • الفرق ' + posMoney(report.difference) + ' ريال • ' + report.status;
      print.disabled = exportFile.disabled = false;
    } catch (error) {
      result.className = 'mrerror';
      result.textContent = error.message;
    }
  });
  for (const [button, save] of [[print, printRows], [exportFile, downloadRows]]) {
    button.addEventListener('click', () => {
      if (!report) return;
      try { save(title + ' • إدخال يدوي', report.rows); }
      catch { result.textContent = 'تعذّر تجهيز الملف. أعد المحاولة.'; result.className = 'mrerror'; }
    });
  }
  return () => section.remove();
}
