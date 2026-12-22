export const brand = "مَلاذ | HRB Smart House";
const homeKinds = /* SMART_EDGE_SOURCE_KINDS */ [];
const sourceReviews = {
  CAMERA_ONVIF: ["كاميرا منزلية · ONVIF", "راجعت دعم الكاميرا لمعيار ONVIF في دليلها"],
  CAMERA_RTSP: ["بث الكاميرا · RTSP", "راجعت دعم الكاميرا للبث المحلي عبر RTSP"],
  NVR_EXPORT: ["التصدير من مسجّل المنزل · NVR", "راجعت خيارات تصدير المقاطع من المسجّل"],
};
export const plans = [
  { name: "قبل الخروج", prompt: "تذكير قبل المغادرة", hint: "اكتب بندًا إضافيًا للمتابعة", items: ["راجعت الأبواب والنوافذ","تحقّقت من تجهيزات المطبخ","راجعت الإضاءة والأجهزة غير المستخدمة","راجعت احتياجات من سيبقى في المنزل"] },
  { name: "قبل النوم", prompt: "تذكير مسائي", hint: "ما الذي تريد مراجعته الليلة؟", items: ["راجعت إغلاق المداخل","تحقّقت من خلو الممرات من العوائق","راجعت إضاءة الممرات الليلية","تأكدت من مكان وسائل الاتصال"] },
  { name: "استقبال ضيف", prompt: "تذكير للاستقبال", hint: "ما الذي يحتاج إلى ترتيب؟", items: ["حدّدت المساحات المخصصة للضيوف","راجعت خصوصية الغرف والشاشات","راجعت صلاحيات الدخول المؤقتة","حدّدت موعد مراجعة الصلاحيات بعد الزيارة"] },
  ...homeKinds.map(source => ({
    source, name: sourceReviews[source][0], prompt: "تذكير للمراجعة", hint: "ما الذي يحتاج إلى متابعة؟",
    items: [
      sourceReviews[source][1],
      "راجعت حدود التصوير وخصوصية أفراد المنزل",
      "راجعت من يملك صلاحية الاطّلاع على التسجيلات",
      "حدّدت مدة الاحتفاظ بالمقاطع ومن يتولى حذفها",
    ],
  })),
];
const fileName = "home-review.txt";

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
  const sources = document.createElement("optgroup");
  sources.label = "مراجعة مصادر المنزل · HRB Smart Edge";
  for (const plan of plans) {
    const option = new Option(plan.name);
    if (plan.source) sources.append(option);
    else kind.add(option);
  }
  if (sources.childElementCount) kind.append(sources);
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
