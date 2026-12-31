// Read-only SAR review. Each invocation covers one account and one statement.
// Never deduplicate a statement or post entries based on these review signals.
const levels = ['low', 'medium', 'high', 'critical'];

function add(a, b) {
  const result = a + b;
  if (!Number.isSafeInteger(result)) throw new Error('تجاوز الرصيد أو المجموع نطاق الحساب الدقيق بالهللة.');
  return result;
}

function halalas(value, field, fallback = null) {
  if (value == null || value === '') return fallback;
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  const parts = /^(-?)(\d{1,14})(?:\.(\d{1,2}))?$/.exec(text);
  if (parts) {
    const magnitude = Number(parts[2] + (parts[3] || '').padEnd(2, '0'));
    if (Number.isSafeInteger(magnitude)) return parts[1] && magnitude ? -magnitude : magnitude;
  }
  throw new Error(`راجع ${field}. اكتب المبلغ بالريال دون فواصل وبمنزلتين عشريتين كحد أقصى.`);
}

function dateKey(value, field) {
  if (typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    const utc = new Date(value + 'T00:00:00Z');
    if (Number.isFinite(utc.getTime()) && utc.toISOString().slice(0, 10) === value) return value;
  }
  throw new Error(`تاريخ غير صالح في ${field}. استخدم صيغة سنة-شهر-يوم.`);
}

function label(value, field) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000\u202a-\u202e\u2066-\u2069]/.test(value))
    throw new Error(`نص غير صالح في ${field}.`);
  return value.trim();
}

function groupBy(list, keyOf) {
  const map = new Map();
  for (const item of list) {
    const key = keyOf(item);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

function signal(item, level, reason) {
  if (levels.indexOf(level) > levels.indexOf(item.risk)) item.risk = level;
  item.reasons.push(reason);
}

function conflict(item, level, reason) {
  item.match = 'conflict';
  signal(item, level, reason);
}

// Check in chronological order without mutating source order. If the account
// opens mid-statement, infer the opening from the earliest observed balance.
// Re-anchor after a difference so later correct rows are not blamed for it.
function balances(items, opening, singleDayOrder = 'oldest') {
  if (!['oldest', 'newest'].includes(singleDayOrder)) throw new Error('حدّد ترتيب حركات اليوم الواحد.');
  let direction = 0;
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1].date, next = items[i].date;
    if (prev === next) continue;
    const sign = next > prev ? 1 : -1;
    if (direction && sign !== direction) throw new Error('رتّب حركات الكشف بالتاريخ تصاعديًا أو تنازليًا قبل المراجعة.');
    direction = sign;
  }
  let current = opening, delta = 0, errors = 0;
  // Calendar dates alone cannot determine the order within a one-day file.
  // Never pick a direction by minimising errors: an actual discrepancy could disappear.
  const singleDay = direction === 0 && items.length > 1;
  const reverse = direction < 0 || (singleDay && singleDayOrder === 'newest');
  const ordered = reverse ? [...items].reverse() : items;
  for (const item of ordered) {
    const change = item.creditHalalas - item.debitHalalas;
    delta = add(delta, change);
    if (current !== null) current = add(current, change);
    if (item.balanceHalalas === null) continue;
    if (current === null) {
      opening = add(item.balanceHalalas, -delta);
    } else if (current !== item.balanceHalalas) {
      errors++;
      item.expectedBalanceHalalas = current;
      conflict(item, 'critical', 'الرصيد الوارد في الكشف لا يطابق الرصيد السابق بعد احتساب الحركة.');
    }
    current = item.balanceHalalas;
  }
  return {
    openingHalalas: opening, closingHalalas: current, balanceErrors: errors,
    singleDay, newestFirst: reverse,
    expectedClosingHalalas: opening === null ? null : add(opening, delta),
  };
}

function matchReceipts(items, receipts) {
  const rowsByRef = groupBy(items, r => r.reference);
  const receiptsByRef = groupBy(receipts, r => r.reference);

  // Reserve every receipt whose reference occurs in the statement, including
  // disputed references. Amount-only suggestions can never consume these.
  for (const item of items) {
    if (!item.reference) continue;
    if (rowsByRef.get(item.reference).length > 1) {
      conflict(item, 'high', 'مرجع مكرر في كشف البنك. احتُفظ بجميع الحركات للمراجعة.');
      continue;
    }
    if (!item.creditHalalas) continue;
    const byRef = receiptsByRef.get(item.reference);
    if (!byRef) continue;
    if (byRef.length !== 1) {
      conflict(item, 'high', 'المرجع مرتبط بأكثر من تحصيل في النظام.');
      continue;
    }
    const receipt = byRef[0];
    if (receipt.amountHalalas !== item.creditHalalas) {
      conflict(item, 'high', 'المرجع يطابق تحصيلًا بمبلغ مختلف.');
    } else if (receipt.date !== item.date) {
      conflict(item, 'medium', 'المرجع والمبلغ متطابقان وتاريخ التحصيل مختلف.');
    } else if (item.match !== 'conflict') {
      item.match = 'matched';
      item.invoiceNumber = receipt.invoiceNumber;
    }
  }

  const available = receipts.filter(r => !r.reference || (
    !rowsByRef.has(r.reference) && receiptsByRef.get(r.reference).length === 1
  ));
  const byAmount = groupBy(available, r => r.date + '/' + r.amountHalalas);
  const pending = groupBy(items.filter(i => i.creditHalalas && i.match === 'unmatched'),
    i => i.date + '/' + i.creditHalalas);
  for (const [key, pool] of pending) {
    const options = byAmount.get(key);
    if (!options) continue;
    if (options.length === 1 && pool.length === 1) {
      pool[0].match = 'suggested';
      pool[0].invoiceNumber = options[0].invoiceNumber;
      signal(pool[0], 'medium', 'اقتراح حسب المبلغ والتاريخ فقط. راجع مرجع التحصيل يدويًا.');
    } else {
      for (const row of pool) signal(row, 'medium', 'توجد عدة احتمالات للمبلغ والتاريخ. تعذّر تحديد فاتورة بعينها.');
    }
  }
}

function patterns(items, threshold) {
  // Source data has calendar dates only. No minute-scale velocity or verified
  // counterparty identity can be inferred from repeated free text.
  const scope = x => x.date + (x.creditHalalas ? '/in/' : '/out/');
  const amount = x => x.creditHalalas || x.debitHalalas;
  const sameAmount = groupBy(items, x => scope(x) + amount(x));
  const sameMemo = groupBy(items, x => x.description && scope(x) + x.description.replace(/\s+/g, ' ').toLowerCase());
  for (const item of items) {
    if (amount(item) >= threshold) signal(item, 'high', 'قيمة الحركة بلغت حد المبلغ الكبير المحدد أو تجاوزته.');
  }
  for (const group of sameAmount.values()) {
    if (group.length >= 3) {
      for (const item of group) signal(item, 'medium', 'تكرر المبلغ في الاتجاه نفسه ثلاث مرات أو أكثر في يوم واحد.');
    }
    const withoutRef = group.filter(x => !x.reference);
    for (const copies of groupBy(withoutRef, r => r.description || ' ').values()) {
      if (copies.length < 2) continue;
      for (const item of copies) conflict(item, 'high', 'حركات متشابهة بلا مرجع في التاريخ نفسه. تحقّق من احتمال التكرار.');
    }
  }
  for (const group of sameMemo.values()) {
    const small = group.filter(x => amount(x) < threshold);
    if (small.length >= 3 && small.reduce((s, x) => add(s, amount(x)), 0) >= threshold) {
      for (const item of small) signal(item, 'high', 'احتمال تجزئة مبلغ. مجموع حركات أصغر بالبيان والاتجاه نفسيهما في يوم واحد بلغ الحد المحدد.');
    } else if (group.length >= 3) {
      for (const item of group) signal(item, 'medium', 'تكرر البيان في الاتجاه نفسه ثلاث مرات أو أكثر في يوم واحد.');
    }
  }
}

export function reviewBank(rows, candidates = [], options = {}) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('لا توجد حركات بنكية للمراجعة.');
  if (!Array.isArray(candidates) || rows.length > 50000 || candidates.length > 50000)
    throw new Error('استخدم كشفًا وقائمة تحصيلات بحد أقصى ٥٠ ألف حركة لكل منهما.');
  const threshold = halalas(options.largeAmount ?? 10000, 'حد المبلغ الكبير');
  if (!threshold || threshold < 0) throw new Error('أدخل حدًا موجبًا للمبلغ الكبير.');
  const opening = halalas(options.openingBalance, 'الرصيد الافتتاحي');
  let totalDebitHalalas = 0, totalCreditHalalas = 0;
  const items = Array.from(rows, (row, index) => {
    const field = 'الحركة رقم ' + (index + 1);
    const date = dateKey(row?.date, field);
    if (row.currency != null && row.currency !== 'SAR') throw new Error(`عملة غير مدعومة في ${field}.`);
    const debitHalalas = halalas(row.debit, 'المدين في ' + field, 0);
    const creditHalalas = halalas(row.credit, 'الدائن في ' + field, 0);
    if (debitHalalas < 0 || creditHalalas < 0 || Boolean(debitHalalas) === Boolean(creditHalalas))
      throw new Error(`راجع ${field}. يلزم مبلغ موجب في أحد العمودين فقط، المدين أو الدائن.`);
    totalDebitHalalas = add(totalDebitHalalas, debitHalalas);
    totalCreditHalalas = add(totalCreditHalalas, creditHalalas);
    return {
      index, date, reference: label(row.reference, field), description: label(row.description, field),
      debit: row.debit ?? '', credit: row.credit ?? '', balance: row.balance ?? '',
      debitHalalas, creditHalalas, balanceHalalas: halalas(row.balance, 'الرصيد في ' + field),
      match: 'unmatched', invoiceNumber: '', risk: 'low', reasons: [],
    };
  });
  const receipts = Array.from(candidates, (row, index) => {
    const field = 'التحصيل رقم ' + (index + 1);
    const date = dateKey(row?.date, field);
    if ((row.currency != null && row.currency !== 'SAR') || (row.status != null && row.status !== 'PAID'))
      throw new Error(`يلزم تحصيل مسدّد بالريال في ${field}.`);
    const amountHalalas = halalas(row.amount, field);
    const invoiceNumber = label(row.invoiceNumber, field);
    if (!amountHalalas || amountHalalas < 0 || !invoiceNumber)
      throw new Error(`تحقق من مبلغ ${field} ورقم الفاتورة.`);
    return { date, reference: label(row.reference, field), amountHalalas, invoiceNumber };
  });
  const totals = balances(items, opening, options.singleDayOrder);
  patterns(items, threshold);
  matchReceipts(items, receipts);
  const counts = { matched: 0, suggested: 0, conflict: 0, unmatched: 0 };
  for (const item of items) counts[item.match]++;
  return {
    items, counts, totalDebitHalalas, totalCreditHalalas, ...totals,
    inferredOpening: opening === null && totals.openingHalalas !== null,
  };
}
