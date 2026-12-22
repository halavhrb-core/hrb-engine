export const brand = "دِيوان الأعمال | HRB Office";
export const plans = [
  { name: "تجهيز معاملة", prompt: "الطلب والنتيجة المطلوبة", hint: "ما المطلوب، ولأي جهة، ومتى؟", items: ["تحديد الجهة المستلمة وموضوع الطلب","مراجعة أسماء المرفقات المطلوبة","تدقيق التواريخ ووسيلة المتابعة","مراجعة المسودة مع صاحب الطلب"] },
  { name: "موجز حملة تسويقية", prompt: "رسالة الحملة", hint: "من الجمهور وما الإجراء الذي تريد منه اتخاذه؟", items: ["تحديد الهدف والجمهور المستهدف","اختيار القنوات وصيغة المحتوى","تحديد موعد النشر ومسؤول المراجعة","تحديد مقياس نجاح الحملة"] },
  { name: "تحضير اجتماع", prompt: "محاور النقاش", hint: "ما القرار المطلوب الوصول إليه؟", items: ["تحديد المشاركين وأدوارهم","ترتيب المحاور حسب الأولوية","تجهيز المواد المطلوبة للنقاش","تحديد من يوثّق القرارات ويتابعها"] },
];
const fileName = "office-draft.txt";

export function summary(plan, state) {
  const checked = plan.items.filter((_, i) => state.done.has(i)).length;
  const progress = checked + " من " + plan.items.length;
  const text = [brand, plan.name, state.subject.trim(), state.note.trim(), progress,
    ...plan.items.map((item, i) => (state.done.has(i) ? "✓ " : "○ ") + item)
  ].filter(Boolean).join("\n");
  return { checked, progress, text };
}

function mount() {
  const byId = id => document.getElementById(id);
  const kind = byId("kind"), subject = byId("subject"), note = byId("note");
  const states = plans.map(() => ({ done: new Set(), subject: "", note: "" }));
  let state, plan, speech;
  const stop = () => {
    if (!speech) return;
    speech = null;
    window.speechSynthesis.cancel();
    byId("read").textContent = "قراءة الواجهة";
  };
  const update = () => {
    const { checked, progress, text } = summary(plan, state);
    byId("bar").max = plan.items.length;
    byId("bar").value = checked;
    byId("count").textContent = progress;
    byId("preview").textContent = text;
    byId("feedback").textContent = "";
  };
  function render() {
    stop();
    plan = plans[kind.selectedIndex];
    state = states[kind.selectedIndex];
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
  kind.addEventListener("change", render);
  subject?.addEventListener("input", () => { state.subject = subject.value; update(); });
  note.addEventListener("input", () => { state.note = note.value; update(); });
  byId("download").addEventListener("click", () => {
    const payload = new Blob(["\uFEFF", summary(plan, state).text], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(payload);
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    byId("feedback").textContent = "إذا لم يبدأ التنزيل، يمكنك نسخ النص من المعاينة.";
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
