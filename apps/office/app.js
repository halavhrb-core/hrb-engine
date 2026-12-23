import { groups, searchServices } from "./office-services.mjs";

// Offer document preparation and administrative requests from the pinned directory.
const groupsInScope = new Set(["civil","passport","labor","business","justice","desk","benefits","jobs",
  "property","insurance","finance","other"]);
const documents = new Set(["aptitude","student","print-doc","print-paper","print-art","design","book-cut",
  "book-split","binding","embassy-form","visa-form","vfs","embassy-appointment","visa-file","visa-help",
  "travel-cover","visitor-cover","translate","foreign-track"]);
export function officeServices(query = "") {
  return searchServices(query).filter(row => groupsInScope.has(row.group) || documents.has(row.id));
}
const services = officeServices();

export const brand = "دِيوان الأعمال | HRB Office";
export const plans = [
  { name: "تجهيز معاملة", prompt: "الطلب والنتيجة المطلوبة", hint: "ما المطلوب، ولأي جهة، ومتى؟", items: ["تحديد الجهة المستلمة وموضوع الطلب","مراجعة أسماء المرفقات المطلوبة","تدقيق التواريخ ووسيلة المتابعة","مراجعة المسودة مع صاحب الطلب"] },
  { name: "استوديو التسويق", prompt: "رسالة الحملة", hint: "من الجمهور وما الإجراء الذي تريد منه اتخاذه؟", items: ["تحديد الهدف والجمهور المستهدف","اختيار القنوات وصيغة المحتوى","تحديد موعد النشر ومسؤول المراجعة","تحديد مقياس نجاح الحملة"] },
  { name: "تحضير اجتماع", prompt: "محاور النقاش", hint: "ما القرار المطلوب الوصول إليه؟", items: ["تحديد المشاركين وأدوارهم","ترتيب المحاور حسب الأولوية","تجهيز المواد المطلوبة للنقاش","تحديد من يوثّق القرارات ويتابعها"] },
  { name: "فوترة الخدمات", prompt: "تفاصيل الخدمة", hint: "صف نطاق الخدمة المنجزة", items: ["تحديد الخدمة والعدد","مراجعة السعر المتفق عليه","مطابقة الإجمالي","مراجعة المسودة قبل إصدار الفاتورة"] },
];
const fileName = "office-draft.txt";

// Switching services must never transfer a note or a completed item to another request.
export function createDraftBook() {
  const drafts = new Map();
  return (plan, serviceId = "") => {
    const service = serviceId && services.find(row => row.id === serviceId);
    if (serviceId && (!service || plan !== plans[0])) throw new Error("Invalid Office service");
    const key = serviceId || plan;
    if (!drafts.has(key)) {
      const title = service?.title || "";
      drafts.set(key, { done: new Set(), subject: title, serviceTitle: title, note: "" });
    }
    return drafts.get(key);
  };
}

// Draft only. Price and total are calculated in integer halalas.
export function invoiceDraft(state) {
  const digits = value => String(value || "").trim().replace(/[٠-٩۰-۹]/g, c => c.charCodeAt(0)%16).replace("٫",".");
  const quantity = digits(state.quantity), price = digits(state.price);
  if (!/^\d{1,5}$/.test(quantity) || !+quantity || !/^\d{1,8}(\.\d{1,2})?$/.test(price)) return null;
  const [riyals, fraction = ""] = price.split(".");
  const amount = +riyals * 100 + Number(fraction.padEnd(2,"0"));
  if (!amount) return null;
  const money = n => Math.floor(n/100) + "." + String(n%100).padStart(2,"0");
  return "مسودة فاتورة خدمات · " + +quantity + " × " + money(amount) + " ر.س · الإجمالي قبل الضريبة " + money(amount * +quantity) + " ر.س";
}

export function marketingBrief(state) {
  const brief = {campaign:state.subject.trim(), audience:state.audience?.trim(),
    channel:state.channel?.trim(), message:state.note.trim()};
  return Object.values(brief).every(Boolean) ? brief : null;
}

export function summary(plan, state) {
  const checked = plan.items.filter((_, i) => state.done.has(i)).length;
  const progress = checked + " من " + plan.items.length;
  const subject = state.subject.trim();
  const extra = plan === plans[1] ? [state.audience?.trim() && "الجمهور · " + state.audience.trim(),
    state.channel?.trim() && "القناة · " + state.channel.trim()] : plan === plans[3] ? [invoiceDraft(state)] : [];
  const text = [brand, plan.name, state.serviceTitle, subject !== state.serviceTitle && subject, ...extra, state.note.trim(), progress,
    ...plan.items.map((item, i) => (state.done.has(i) ? "✓ " : "○ ") + item)
  ].filter(Boolean).join("\n");
  return { checked, progress, text };
}

function mount() {
  const byId = id => document.getElementById(id);
  const kind = byId("kind"), subject = byId("subject"), note = byId("note");
  const query = byId("query"), service = byId("service");
  const draft = createDraftBook();
  function filterDirectory() {
    const selected = service.value;
    const rows = officeServices(query.value);
    const current = services.find(row => row.id === selected);
    service.replaceChildren(new Option("معاملة عامة", ""));
    // A search narrows the list without changing the draft already open.
    if (current && !rows.includes(current)) service.add(new Option(current.title, current.id));
    for (const [key, label] of Object.entries(groups)) {
      const group = document.createElement("optgroup");
      group.label = label;
      for (const row of rows) if (row.group === key) group.append(new Option(row.title, row.id));
      if (group.childElementCount) service.append(group);
    }
    service.value = selected;
    byId("matches").textContent = rows.length ? `(${rows.length} من ${services.length})` : "لا توجد نتائج مطابقة";
  }
  let state, plan, speech;
  const stop = () => {
    if (!speech) return;
    speech = null;
    window.speechSynthesis.cancel();
    byId("read").textContent = "قراءة الواجهة";
  };
  const update = () => {
    const invoice = plan === plans[3] && invoiceDraft(state);
    byId("total").textContent = invoice || "أدخل اسم الخدمة وعددًا صحيحًا وسعرًا موجبًا بمنزلتين عشريتين كحد أقصى.";
    byId("download").disabled = plan === plans[3] && !(invoice && state.subject.trim());
    byId("brief").disabled = plan !== plans[1] || !marketingBrief(state);
    const { checked, progress, text } = summary(plan, state);
    byId("bar").max = plan.items.length;
    byId("bar").value = checked;
    byId("count").textContent = progress;
    byId("preview").textContent = text;
    byId("feedback").textContent = "";
  };
  const fields = ["channel","audience","quantity","price"];
  for (const name of fields) byId(name).oninput = () => {
    state[name] = byId(name).value;
    update();
  };
  function render() {
    stop();
    plan = plans[kind.selectedIndex];
    byId("directory").hidden = plan !== plans[0];
    state = draft(plan, plan === plans[0] ? service.value : "");
    byId("marketing").hidden = byId("brief").hidden = plan !== plans[1];
    byId("billing").hidden = plan !== plans[3];
    byId("subjectLabel").textContent = plan === plans[3] ? "اسم الخدمة" : plan === plans[1] ? "اسم الحملة" : "الموضوع (اختياري)";
    for (const name of fields) byId(name).value = state[name] || "";
    if (subject) subject.value = state.subject;
    byId("prompt").textContent = plan.prompt;
    note.placeholder = plan.hint;
    note.value = state.note;
    byId("list").replaceChildren(...plan.items.map((item, index) => {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = state.done.has(index);
      box.addEventListener("change", () => {
        if (box.checked) state.done.add(index);
        else state.done.delete(index);
        update();
      });
      label.append(box, item);
      return label;
    }));
    update();
  }
  plans.forEach(plan => kind.add(new Option(plan.name)));
  filterDirectory();
  query.addEventListener("input", filterDirectory);
  service.addEventListener("change", render);
  kind.addEventListener("change", render);
  subject?.addEventListener("input", () => { state.subject = subject.value; update(); });
  note.addEventListener("input", () => { state.note = note.value; update(); });
  function download(payload, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(payload);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    byId("feedback").textContent = "طُلب تنزيل الملف إلى جهازك.";
  }
  byId("brief").addEventListener("click", () => {
    const brief = plan === plans[1] && marketingBrief(state);
    if (brief) download(new Blob([JSON.stringify(brief,null,2)], {type:"application/json"}), "office-brief.json");
  });
  byId("download").addEventListener("click", () => {
    if (!byId("download").disabled) download(new Blob(["\uFEFF",summary(plan,state).text], {type:"text/plain;charset=utf-8"}), fileName);
  });
  byId("read").addEventListener("click", () => {
    if (speech) return stop();
    const failure = () => { byId("read").textContent = "القراءة غير متاحة"; };
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return failure();
    // Static labels only. Personal input and checklist state stay off the speech queue.
    const copy = [brand, document.querySelector("h1").textContent, plan.name, plan.prompt, ...plan.items];
    const utterance = new SpeechSynthesisUtterance([...new Set(copy)].join(". "));
    utterance.lang = "ar-SA";
    utterance.onend = () => { if (speech === utterance) { speech = null; byId("read").textContent = "قراءة الواجهة"; } };
    utterance.onerror = () => { if (speech === utterance) { speech = null; failure(); } };
    speech = utterance;
    byId("read").textContent = "إيقاف القراءة";
    window.speechSynthesis.speak(utterance);
  });
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape") stop(); });
  render();
}
if (typeof document !== "undefined") mount();
