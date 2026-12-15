// Shared, side-effect-free helpers for existing HRB support/accounting routers.
// Riyadh calendar is explicit preview input, not a contracted or enforced SLA.
export function epochMs(value) {
  if (value === null || value === undefined || value === "" || (typeof value !== "number" && typeof value !== "string")) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 && n <= 4102444800000 ? n : null;
}

export function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function validCalendar(p) {
  return Array.isArray(p.workingDays) && p.workingDays.length >= 1 && p.workingDays.length <= 7 &&
    new Set(p.workingDays).size === p.workingDays.length &&
    p.workingDays.every(d => Number.isInteger(d) && d >= 0 && d <= 6) &&
    Number.isInteger(p.startMinute) && Number.isInteger(p.endMinute) &&
    p.startMinute >= 0 && p.endMinute <= 1440 && p.endMinute - p.startMinute >= 60 &&
    Number.isInteger(p.targetMinutes) && p.targetMinutes >= 1 && p.targetMinutes <= 10080 &&
    Array.isArray(p.holidays) && p.holidays.length <= 90 && p.holidays.every(validDay);
}

export function workDeadline(createdMs, p) {
  const started = epochMs(createdMs);
  if (started === null || !validCalendar(p)) return null;
  const minute = 60000, day = 86400000, offset = 180 * minute;
  const holidays = new Set(p.holidays);
  let remaining = p.targetMinutes * minute;
  const firstDay = Math.floor((started + offset) / day) * day;
  for (let i = 0; i < 366; i++) {
    const localDay = firstDay + i * day;
    const date = new Date(localDay);
    if (!p.workingDays.includes(date.getUTCDay()) || holidays.has(date.toISOString().slice(0, 10))) continue;
    const start = Math.max(started, localDay + p.startMinute * minute - offset);
    const end = localDay + p.endMinute * minute - offset;
    if (start >= end) continue;
    if (remaining <= end - start) return start + remaining;
    remaining -= end - start;
  }
  return null;
}

export function supportTiming(createdMs, nowMs, p) {
  const now = epochMs(nowMs), created = epochMs(createdMs);
  const deadlineMs = now === null || created === null || created > now ? null : workDeadline(created, p);
  return { deadlineMs, state: deadlineMs === null || now === null ? "UNVERIFIED" : now >= deadlineMs ? "DUE_OR_OVERDUE" : deadlineMs - now <= 3600000 ? "DUE_WITHIN_1H_CLOCK" : "WITHIN_TARGET" };
}

export function deviceHeartbeat(linked, trustState, lastSeen, nowMs, freshnessMinutes) {
  const lastSeenMs = epochMs(lastSeen), now = epochMs(nowMs);
  const state = !linked ? "UNLINKED" : trustState === "REVOKED" ? "REVOKED" :
    !trustState || lastSeenMs === null || now === null || lastSeenMs > now || !Number.isInteger(freshnessMinutes) || freshnessMinutes < 1
      ? "UNVERIFIED" : now - lastSeenMs <= freshnessMinutes * 60000 ? "RECENT_HEARTBEAT" : "STALE_HEARTBEAT";
  return { state, lastSeenMs: linked ? lastSeenMs : null, liveConnectionVerified: false };
}

export function parseHalalas(value) {
  if (typeof value !== "string" || !/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function decimalHalalas(value) {
  const sign = value < 0n ? "-" : "";
  const abs = value < 0n ? -value : value;
  return sign + String(abs / 100n) + "." + String(abs % 100n).padStart(2, "0");
}

export function previewOpeningBalances(lines, accounts) {
  const byCode = new Map(accounts.map(a => [a.code, a]));
  const duplicates = new Set();
  const errors = [];
  let totalDebit = 0n, totalCredit = 0n;
  if (lines.length < 2 || lines.length > 500) errors.push({ row: null, code: "LINE_COUNT" });
  const mapped = lines.map((line, index) => {
    const row = index + 1, account = byCode.get(line.accountCode);
    const debit = parseHalalas(line.debit), credit = parseHalalas(line.credit);
    if (duplicates.has(line.accountCode)) errors.push({ row, code: "DUPLICATE_ACCOUNT" });
    duplicates.add(line.accountCode);
    if (!account) errors.push({ row, code: "ACCOUNT_NOT_FOUND_OR_INACTIVE" });
    else if (!["asset", "liability", "equity"].includes(account.type)) errors.push({ row, code: "NOT_BALANCE_SHEET_ACCOUNT" });
    if (debit === null || credit === null || !((debit > 0n && credit === 0n) || (credit > 0n && debit === 0n))) errors.push({ row, code: "INVALID_DEBIT_CREDIT" });
    if (debit !== null) totalDebit += debit;
    if (credit !== null) totalCredit += credit;
    return { row, accountCode: line.accountCode, accountId: account?.id ?? null, accountName: account?.name ?? null, debit: debit === null ? null : decimalHalalas(debit), credit: credit === null ? null : decimalHalalas(credit) };
  });
  if (totalDebit !== totalCredit || totalDebit === 0n) errors.push({ row: null, code: "UNBALANCED_OR_ZERO" });
  return { valid: errors.length === 0, currency: "SAR", totalDebit: decimalHalalas(totalDebit), totalCredit: decimalHalalas(totalCredit), difference: decimalHalalas(totalDebit - totalCredit), lines: mapped, errors, posted: false };
}
