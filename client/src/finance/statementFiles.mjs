// Browser only. No uploaded content is sent to an external service.
const MAX_FILE = 5 * 1024 * 1024;
const MAX_INFLATED = 20 * 1024 * 1024;
const MAX_ROWS = 10001;
const MAX_COLS = 64;
const encoder = new TextEncoder();
const fail = message => { throw new Error(message); };
function decode(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { fail('تعذّرت قراءة النص. احفظ الملف بترميز UTF-8.'); }
}
function clean(value) {
  return String(value ?? '').replace(/[\u200e\u200f\u061c\ufeff]/g, '').trim();
}
function normalize(value) {
  return clean(value).replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
}
function heading(value) {
  return clean(value).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[\s_()\-.:/ـ\u064b-\u065f]/g, '')
    .replace(/(?:sar|رس|ريال)$/, '');
}
const statementColumns = new Map();
for (const [name, aliases] of Object.entries({
  date: ['التاريخ', 'تاريخ', 'تاريخ الحركة', 'تاريخ العملية', 'تاريخ المعاملة', 'transaction date', 'posting date'],
  reference: ['المرجع', 'مرجع', 'الرقم المرجعي', 'رقم المرجع', 'رقم العملية', 'رقم الحركة', 'ref', 'reference number', 'ref no', 'transaction id', 'id'],
  description: ['الوصف', 'وصف', 'البيان', 'بيان', 'التفاصيل', 'تفاصيل العملية', 'وصف العملية', 'تفاصيل', 'narration', 'details', 'transaction description'],
  debit: ['مدين', 'المبلغ المدين', 'المدين', 'سحب', 'مسحوبات', 'withdrawal', 'withdrawals', 'debit amount'],
  credit: ['دائن', 'المبلغ الدائن', 'الدائن', 'إيداع', 'إيداعات', 'deposit', 'deposits', 'credit amount'],
  amount: ['مبلغ', 'المبلغ', 'قيمة العملية', 'transaction amount', 'signed amount'],
  balance: ['الرصيد', 'رصيد', 'الرصيد الجاري', 'الرصيد بعد العملية', 'running balance', 'closing balance'],
  currency: ['العملة', 'عملة', 'رمز العملة', 'عملة الحساب', 'عملة العملية', 'عملة الحركة', 'عملة المعاملة',
    'currency code', 'ccy', 'curr', 'account currency', 'transaction currency', 'account ccy', 'transaction ccy'],
  account: ['الحساب', 'رقم الحساب', 'رقم حساب', 'رقم الحساب البنكي', 'الحساب البنكي', 'حساب',
    'account number', 'account no', 'account #', 'account id', 'bank account', 'bank account number', 'acct', 'acct no', 'a/c no'],
  iban: ['الآيبان', 'آيبان', 'رقم الآيبان', 'رقم الحساب الدولي', 'رقم الحساب المصرفي الدولي', 'account iban'],
  direction: ['الاتجاه', 'اتجاه', 'اتجاه الحركة', 'اتجاه العملية', 'مدين/دائن', 'دائن/مدين', 'وارد/صادر',
    'transaction direction', 'debit/credit', 'credit/debit', 'dr/cr', 'cr/dr', 'd/c', 'c/d', 'debit credit indicator'],
  type: ['النوع', 'نوع', 'نوع الحركة', 'نوع العملية', 'نوع المعاملة', 'transaction type'],
})) {
  for (const key of [name, ...aliases]) statementColumns.set(heading(key), name);
}

// Only validate a supplied direction. Never silently turn a positive debit
// into a receipt, or guess the sign from a free-form transaction description.
function validateDirection(value, isDebit, line, optionalType) {
  const mark = value.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[.\sـ\u064b-\u065f]/g, '');
  const outgoing = ['debit', 'dr', 'd', 'withdrawal', 'outgoing', 'out', 'مدين', 'المدين', 'سحب', 'صادر', 'خصم'].includes(mark);
  const incoming = ['credit', 'cr', 'c', 'deposit', 'incoming', 'in', 'داين', 'الداين', 'دائن', 'الدائن', 'ايداع', 'وارد'].includes(mark);
  if (!outgoing && !incoming) {
    // With separate debit/credit columns, a generic type may just be a category.
    if (optionalType) return;
    fail('الصف ' + line + '، اتجاه الحركة غير واضح. استخدم عمودي مدين ودائن وحدّد الاتجاه صراحةً.');
  }
  if (outgoing !== isDebit) fail('الصف ' + line + '، اتجاه الحركة يتعارض مع المبلغ. راجع إشارة المبلغ أو استخدم عمودي مدين ودائن.');
}

function parseDate(value, line, excelEpoch) {
  const s = normalize(value);
  if (excelEpoch !== null && /^\d{1,6}(?:\.\d+)?$/.test(s)) {
    const day = Math.floor(Number(s));
    if (day >= 61 && day <= 100000) return new Date(excelEpoch + day * 86400000).toISOString().slice(0, 10);
  }
  const parts = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:(?:T| )\d\d?:\d\d(?::\d\d(?:\.\d+)?)?)?$/.exec(s);
  if (parts) {
    let [, y, m, d] = parts.map(Number);
    if (parts[3].length === 4) [d, y] = [y, d];
    if (y >= 1900 && y <= 9999 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const date = new Date(Date.UTC(y, m - 1, d));
      if (date.getUTCDate() === d) return date.toISOString().slice(0, 10);
    }
  }
  fail('الصف ' + line + '، تاريخ غير صالح. استخدم سنة-شهر-يوم أو يوم/شهر/سنة.');
}
function statementMoney(value, line, label) {
  let s = normalize(value).replace(/٫/g, '.').replace(/٬/g, ',').replace(/−/g, '-');
  if (!s || s === '-') return '';
  s = s.replace(/^(?:SAR|ر\.?\s*س\.?|ريال)\s*|\s*(?:SAR|ر\.?\s*س\.?|ريال)$/gi, '').trim();
  if (/^\([^()]+\)$/.test(s)) s = '-' + s.slice(1, -1);
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s)) fail('الصف ' + line + '، قيمة «' + label + '» غير صالحة. استخدم منزلتين عشريتين على الأكثر.');
  return s.replace(/,/g, '').replace(/^\+/, '').replace(/^(-?)0+(?=\d)/, '$1');
}
function convertRows(input, excelEpoch = null) {
  if (input.length < 2) fail('يلزم صف عناوين وحركة واحدة على الأقل.');
  const headers = input[0].values;
  const mapping = new Map();
  headers.forEach((field, index) => {
    const key = statementColumns.get(heading(field));
    if (key && mapping.has(key)) fail('عمود مكرر في العناوين «' + clean(field).slice(0, 50) + '».');
    if (key) mapping.set(key, index);
  });
  if (!mapping.has('date')) fail('ينقص الكشف عمود التاريخ.');
  const signed = mapping.has('amount');
  if (signed && (mapping.has('debit') || mapping.has('credit'))) fail('اختر عمود المبلغ الموقّع أو عمودي المدين والدائن فقط.');
  if (!signed && !(mapping.has('debit') && mapping.has('credit'))) fail('يلزم عمودا مدين ودائن أو عمود مبلغ موقّع.');
  const accountKeys = ['account', 'iban'].filter(key => mapping.has(key));
  const accountValues = new Map();
  return input.slice(1).map(({ values, line }) => {
    if (values.length > headers.length && values.slice(headers.length).some(v => clean(v))) fail('الصف ' + line + '، عدد القيم يتجاوز العناوين. راجع الفواصل.');
    const get = key => clean(values[mapping.get(key)]);
    if (mapping.has('currency')) {
      const currency = get('currency').replace(/[.\s]/g, '').toLowerCase();
      if (!['ريال', 'ريالسعودي', 'الريالالسعودي', 'رس', 'sar'].includes(currency)) fail('الصف ' + line + '، حدّد العملة. لا يُدعم إلا الريال السعودي.');
    }
    for (const key of accountKeys) {
      const raw = normalize(get(key));
      const id = key === 'iban' ? raw.replace(/\s/g, '').toUpperCase() : raw;
      if (!id || (accountValues.has(key) && accountValues.get(key) !== id)) {
        fail('الصف ' + line + '، يلزم تحديد حساب واحد في جميع حركات الكشف. افصل كل حساب في ملف مستقل.');
      }
      accountValues.set(key, id);
    }
    const date = parseDate(get('date'), line, excelEpoch);
    const reference = get('reference');
    const description = get('description');
    const balance = statementMoney(get('balance'), line, 'الرصيد');
    let debit = statementMoney(get('debit'), line, 'مدين');
    let credit = statementMoney(get('credit'), line, 'دائن');
    if (signed) {
      const amount = statementMoney(get('amount'), line, 'المبلغ');
      if (amount.startsWith('-')) debit = amount.slice(1);
      else credit = amount;
    }
    const positive = x => /[1-9]/.test(x);
    if (debit.startsWith('-') || credit.startsWith('-') || positive(debit) === positive(credit)) {
      fail('الصف ' + line + '، يلزم مبلغ موجب في جانب واحد فقط من مدين أو دائن.');
    }
    if (mapping.has('direction')) validateDirection(get('direction'), positive(debit), line, false);
    if (mapping.has('type')) validateDirection(get('type'), positive(debit), line, !signed || mapping.has('direction'));
    return { date, reference, description, debit, credit, balance };
  });
}

export function parseStatement(text) {
  if (typeof text !== 'string' || text.length > MAX_FILE || text.includes('\0')) fail('النص غير صالح أو كبير جدًا.');
  const body = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const header = body.trimStart().split('\n', 1)[0];
  const delimiter = ['\t', ';', ',', '،'].find(c => header.includes(c));
  if (!delimiter) fail('لم تُعرف الفواصل. استخدم CSV أو انسخ الأعمدة من Excel.');
  let field = '', quoted = false, closed = false, line = 1, start = 1, row = [];
  const input = [];
  for (let i = 0; i <= body.length; i++) {
    const ch = body[i] ?? '\n';
    if (quoted) {
      if (ch === '"') {
        if (body[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else {
        field += ch;
        if (ch === '\n') line++;
      }
    } else if (ch === delimiter || ch === '\n') {
      row.push(field);
      if (row.length > MAX_COLS) fail('الصف ' + start + ' يتجاوز 64 عمودًا.');
      field = ''; closed = false;
      if (ch === '\n') {
        if (row.some(v => clean(v))) input.push({ values: row, line: start });
        if (input.length > MAX_ROWS) fail('حد الاستيراد 10000 حركة.');
        row = []; start = ++line;
      }
    } else if (ch === '"' && !field && !closed) quoted = true;
    else if (ch === '"' || (closed && ch.trim())) fail('الصف ' + start + '، خطأ في علامات الاقتباس.');
    else if (!closed) field += ch;
    if (field.length > 32767) fail('الصف ' + start + '، نص الخلية طويل جدًا.');
  }
  if (quoted) fail('الصف ' + start + '، علامة اقتباس غير مغلقة.');
  return convertRows(input);
}

// Only open the workbook, its relationships, shared strings and a single sheet.
// Enforce caps on actual output as well as declared sizes.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});
function crc(bytes) {
  let value = -1;
  for (const byte of bytes) value = (value >>> 8) ^ crcTable[(value ^ byte) & 255];
  return (value ^ -1) >>> 0;
}
function workbookParts(bytes) {
  const invalid = () => fail('ملف Excel تالف أو مشفّر أو غير مدعوم.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = i => view.getUint16(i, true);
  const u32 = i => view.getUint32(i, true);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && u32(end) !== 0x06054b50) end--;
  if (end < Math.max(0, bytes.length - 65557) || u16(end + 10) > 256 || end + 22 + u16(end + 20) !== bytes.length) invalid();
  let pos = u32(end + 16), total = 0;
  const directory = new Map();
  for (let i = 0; i < u16(end + 10); i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50 || (u16(pos + 8) & 1)) invalid();
    const name = decode(bytes.subarray(pos + 46, pos + 46 + u16(pos + 28)));
    const size = u32(pos + 24);
    total += size;
    if (total > MAX_INFLATED) fail('يتجاوز حجم ملف Excel بعد الفك 20 ميغابايت.');
    if (directory.has(name) || name.includes('..') || name.includes('\\')) invalid();
    directory.set(name, { size, packed: u32(pos + 20), method: u16(pos + 10), offset: u32(pos + 42), checksum: u32(pos + 16) });
    pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32);
  }
  if (pos !== end) invalid();
  return async (name, optional = false) => {
    if (optional && !directory.has(name)) return null;
    if (!directory.has(name)) invalid();
    const { size, packed, method, offset, checksum } = directory.get(name);
    if (offset + 30 > end || u32(offset) !== 0x04034b50) invalid();
    const start = offset + 30 + u16(offset + 26) + u16(offset + 28);
    if (start + packed > u32(end + 16)) invalid();
    let data = bytes.subarray(start, start + packed);
    if (method === 8) {
      const output = new Uint8Array(size);
      let written = 0;
      try {
        const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (written + value.length > size) { await reader.cancel(); invalid(); }
          output.set(value, written); written += value.length;
        }
      } catch { fail('تعذّر فك ملف Excel. جرّب حفظه بصيغة CSV.'); }
      if (written !== size) invalid();
      data = output;
    } else if (method !== 0) invalid();
    if (data.length !== size || crc(data) !== checksum) invalid();
    const xml = decode(data);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) invalid();
    let tagCount = 0;
    for (let k = 0; k < xml.length; k++) {
      if (xml[k] === '<' && ++tagCount > 1100000) invalid();
    }
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) invalid();
    return doc;
  };
}
const descendants = (el, name) => Array.from(el.getElementsByTagNameNS('*', name));
const content = el => descendants(el, 't').map(t => t.textContent).join('');
async function readWorkbook(bytes) {
  const part = workbookParts(bytes);
  const book = await part('xl/workbook.xml');
  const sheets = descendants(book, 'sheet');
  if (sheets.length !== 1) fail('أرفق ملف Excel يحتوي على ورقة كشف واحدة فقط.');
  const relation = await part('xl/_rels/workbook.xml.rels');
  const id = sheets[0].getAttribute('r:id') || sheets[0].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const link = descendants(relation, 'Relationship').find(r => r.getAttribute('Id') === id);
  const path = (link?.getAttribute('Target') || '').replace(/^\/?xl\//, '');
  if (!link || !/^worksheets\/[\w-]+\.xml$/.test(path) || link.hasAttribute('TargetMode') && link.getAttribute('TargetMode') !== 'Internal') fail('مسار ورقة Excel غير مدعوم.');
  const shared = await part('xl/sharedStrings.xml', true);
  const strings = shared ? descendants(shared, 'si').map(content) : [];
  const sheet = await part('xl/' + path);
  if (descendants(sheet, 'f').length) fail('توجد صيغ في ملف Excel. الصق القيم فقط في ورقة جديدة.');
  const rows = descendants(sheet, 'row');
  if (rows.length > MAX_ROWS) fail('حد الاستيراد 10000 حركة.');
  const records = [];
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    const values = [], line = Number(rows[i].getAttribute('r')) || i + 1;
    for (const cell of descendants(rows[i], 'c')) {
      const key = /^([A-Z]{1,2})\d+$/.exec(cell.getAttribute('r') || '');
      const col = key ? [...key[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : -1;
      if (col < 0 || col >= MAX_COLS || col in values) fail('الصف ' + line + '، رقم عمود غير صالح أو مكرر أو أكثر من 64 عمودًا.');
      const type = cell.getAttribute('t');
      const raw = descendants(cell, 'v')[0]?.textContent ?? '';
      const value = type === 'inlineStr' ? content(cell) : type === 's' ? strings[Number(raw)] : raw;
      if (type === 'e' || value === undefined || (type === 's' && !/^\d+$/.test(raw))) fail('خطأ في خلية Excel ضمن الصف ' + line + '.');
      total += value.length;
      if (value.length > 32767 || total > MAX_INFLATED) fail('حجم النص في Excel يتجاوز الحد المدعوم.');
      values[col] = value;
    }
    if (values.some(v => clean(v))) records.push({ values, line });
  }
  const is1904 = /^(1|true)$/.test(descendants(book, 'workbookPr')[0]?.getAttribute('date1904') ?? '');
  return convertRows(records, is1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30));
}
export async function readStatement(file) {
  if (!file || !file.size || file.size > MAX_FILE) fail('اختر ملفًا غير فارغ بحجم لا يتجاوز 5 ميغابايت.');
  if (!/\.(csv|tsv|txt|xlsx)$/i.test(file.name)) fail('أرفق كشف CSV أو TSV أو XLSX.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  return /\.xlsx$/i.test(file.name) ? readWorkbook(bytes) : parseStatement(decode(bytes));
}

// Store literals as inline strings. A value starting with '=' never becomes a formula.
function excelText(value) {
  const text = String(value ?? '');
  if (text.length > 32767 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(text)) fail('نص خلية غير صالح للتصدير إلى Excel.');
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
}
function excelColumn(index) {
  let value = '';
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) value = String.fromCharCode(65 + ((n - 1) % 26)) + value;
  return value;
}
function zipParts(parts) {
  const body = [], directory = [];
  let offset = 0, length = 0;
  for (const [name, xml] of Object.entries(parts)) {
    const key = encoder.encode(name), data = encoder.encode(xml);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc(data), true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, key.length, true);
    body.push(local.buffer, key, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer).set(new Uint8Array(local.buffer, 4), 6);
    entry.setUint32(42, offset, true);
    directory.push(entry.buffer, key);
    offset += 30 + key.length + data.length;
    length += 46 + key.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, directory.length / 2, true);
  end.setUint16(10, directory.length / 2, true);
  end.setUint32(12, length, true);
  end.setUint32(16, offset, true);
  return new Blob([...body, ...directory, end.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
export function makeXlsx(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 100001) fail('عدد صفوف التصدير غير صالح.');
  const sheet = rows.map((row, i) => {
    if (!Array.isArray(row) || row.length > 256) fail('تجاوز عدد أعمدة التصدير الحد المدعوم.');
    const cells = row.map((value, j) => {
      const key = excelColumn(j) + (i + 1);
      if (typeof value === 'number' && Number.isFinite(value)) return '<c r="' + key + '"><v>' + value + '</v></c>';
      return '<c r="' + key + '" t="inlineStr"><is><t xml:space="preserve">' + excelText(value) + '</t></is></c>';
    }).join('');
    return '<row r="' + (i + 1) + '">' + cells + '</row>';
  }).join('');
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relationship = (type, target) => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + office + '/' + type + '" Target="' + target + '"/></Relationships>';
  return zipParts({
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': relationship('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': '<workbook xmlns="' + main + '" xmlns:r="' + office + '"><sheets><sheet name="مَدار" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relationship('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + main + '"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="256" width="23" customWidth="1"/></cols><sheetData>' + sheet + '</sheetData></worksheet>',
  });
}
