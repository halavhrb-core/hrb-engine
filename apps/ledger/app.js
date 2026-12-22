"use strict";
const el = id => document.getElementById(id);
const entries = [];
const money = n => (n / 100).toLocaleString("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const decimal = n => (n / 100).toFixed(2);
function cents(raw) {
  const s = raw.trim().replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15)).replace("٫", ".");
  if (!s) return 0;
  if (!/^\d{1,11}(?:\.\d{1,2})?$/.test(s)) return NaN;
  const [whole, fraction = ""] = s.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
// Reports project the balanced session journal. They never post additional entries.
const accountKey = row => row.account.normalize("NFC").toLowerCase();
function accountTypesMatch(journal, rows) {
  const types = new Map();
  for (const item of [...journal, {rows}]) for (const row of item.rows) {
    const key = accountKey(row);
    if (types.has(key) && types.get(key) !== row.type) return false;
    types.set(key,row.type);
  }
  return true;
}
function accountReport(journal, view) {
  const accounts = new Map();
  for (const item of [...journal].sort((a,b) => a.date.localeCompare(b.date))) {
    for (const row of item.rows) {
      if (view !== "all" && view !== row.type) continue;
      const key = accountKey(row);
      if (!accounts.has(key)) accounts.set(key, {name:row.account, balance:0n, movements:[]});
      const account = accounts.get(key);
      account.balance += BigInt(row.debit) - BigInt(row.credit);
      account.movements.push({date:item.date, memo:item.memo, debit:row.debit, credit:row.credit, balance:account.balance});
    }
  }
  return [...accounts.values()];
}
function balanceLabel(balance) {
  const positive = balance < 0n ? -balance : balance;
  const amount = (positive / 100n).toLocaleString("en-US") + "." + String(positive % 100n).padStart(2,"0");
  return amount + " ر.س" + (balance > 0n ? " مدين" : balance < 0n ? " دائن" : "");
}
function renderAccounts() {
  const target = el("accounts");
  target.replaceChildren();
  for (const account of accountReport(entries,el("view").value)) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const title = document.createElement("span");
    title.textContent = account.name;
    summary.append(title, balanceLabel(account.balance));
    details.append(summary);
    for (const m of account.movements) {
      const row = document.createElement("p");
      row.textContent = m.date + " · " + m.memo + (m.debit ? " · مدين " : " · دائن ") +
        money(m.debit || m.credit) + " · الرصيد " + balanceLabel(m.balance);
      details.append(row);
    }
    target.append(details);
  }
  if (!target.children.length) {
    const empty = document.createElement("p");
    empty.textContent = "لا توجد حركات لهذا النوع. اختر نوع الحساب في سطر القيد لعرض حركاته.";
    target.append(empty);
  }
}
function read() {
  const rows = Array.from(el("lines").children, item => {
    const [account, debit, credit] = item.querySelectorAll("input");
    return {account: account.value.trim(), type:item.querySelector("select").value, debit: cents(debit.value), credit: cents(credit.value)};
  });
  const debit = rows.reduce((sum, r) => sum + r.debit, 0);
  const credit = rows.reduce((sum, r) => sum + r.credit, 0);
  const delta = Math.abs(debit - credit);
  const error = !Number.isFinite(delta) ? "استخدم أرقامًا موجبة ومنزلتين عشريتين كحد أقصى."
    : rows.some(r => r.debit && r.credit) ? "اختر مدينًا أو دائنًا لكل سطر."
    : rows.some(r => !r.credit && !r.debit) ? "أدخل مبلغًا في كل سطر."
    : delta ? "عدّل المبالغ حتى يتساوى الطرفان."
    : rows.some(r => !r.account) ? "أدخل اسم كل حساب."
    : new Set(rows.map(accountKey)).size < 2 ? "اختر حسابين مختلفين على الأقل."
    : !accountTypesMatch(entries,rows) ? "استخدم النوع نفسه لكل حساب في جميع القيود."
    : !el("date").value || !el("memo").value.trim() ? "أكمل التاريخ والبيان." : "";
  for (const [key, value] of Object.entries({debit, credit, delta})) {
    el(key).textContent = Number.isFinite(value) ? money(value) : "—";
  }
  el("state").textContent = error || "القيد متوازن وجاهز للإضافة.";
  el("state").classList.toggle("good", !error);
  return {rows, debit, error};
}
function refresh() {
  const lines = el("lines").children;
  Array.from(lines).forEach((line, i) => {
    line.querySelector("button").disabled = lines.length <= 2;
    line.querySelector("button").setAttribute("aria-label", "حذف السطر " + (i + 1));
    line.querySelector("select").setAttribute("aria-label","نوع الحساب " + (i+1));
    line.querySelectorAll("input").forEach((input, idx) =>
      input.setAttribute("aria-label", ["الحساب", "مدين", "دائن"][idx] + " " + (i + 1)));
  });
  el("add").disabled = lines.length >= 100;
  read();
}
function addLine() {
  const line = el("line").content.firstElementChild.cloneNode(true);
  line.querySelector("button").onclick = () => {line.remove(); refresh();};
  el("lines").append(line);
  refresh();
  return line;
}
function resetLines() {
  el("lines").replaceChildren();
  addLine();
  addLine();
}
if (typeof module !== "undefined") module.exports = {accountReport, accountTypesMatch, balanceLabel, cents};
if (typeof document !== "undefined") {
  const date = new Date();
  el("date").value = new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  el("view").onchange = renderAccounts;
  renderAccounts();
  resetLines();
  el("add").onclick = () => addLine().querySelector("input").focus();
  el("entry").oninput = () => {el("notice").textContent = ""; read();};
  el("entry").onsubmit = event => {
    event.preventDefault();
    const {rows, debit, error} = read();
    if (error) {el("notice").textContent = error; return;}
    const item = {date: el("date").value, memo: el("memo").value.trim(), rows};
    entries.push(item);
    renderAccounts();
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const title = document.createElement("span");
    title.textContent = item.date + " · " + item.memo;
    summary.append(title, money(debit) + " ر.س");
    details.append(summary);
    for (const row of rows) {
      const p = document.createElement("p");
      p.textContent = row.account + (row.debit ? " — مدين " : " — دائن ") + money(row.debit || row.credit);
      details.append(p);
    }
    el("entries").prepend(details);
    el("count").textContent = entries.length;
    el("empty").hidden = true;
    el("export").disabled = false;
    el("notice").textContent = "أُضيف القيد إلى دفتر الجلسة.";
    el("memo").value = "";
    resetLines();
  };
  el("export").onclick = () => {
    const labels = new Map(Array.from(el("line").content.querySelectorAll("option"), o => [o.value,o.textContent]));
    const sheet = [["رقم القيد", "التاريخ", "البيان", "الحساب", "مدين", "دائن", "نوع الحساب"]];
    entries.forEach((item, index) => item.rows.forEach(r =>
      sheet.push([index + 1, item.date, item.memo, r.account, decimal(r.debit), decimal(r.credit), labels.get(r.type)])));
    const quote = value => {
      const s = String(value);
      return '"' + (/^[=+@\-\t\r]/.test(s) ? "'" : "") + s.replace(/"/g, '""') + '"';
    };
    const csv = sheet.map(row => row.map(quote).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF", csv], {type:"text/csv;charset=utf-8"}));
    a.download = "HRB-Ledger.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
}
