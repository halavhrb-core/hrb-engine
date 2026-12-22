// حَصاد — adapted from the v6 HRB farm app. See SOURCES.md.
export const irrigation = {"PIVOT":"ري محوري","DRIP":"ري بالتنقيط","FLOOD":"ري بالغمر","OTHER":"أخرى"};
export const cultivation = {"CONTINUOUS":"مستمر","SEASONAL":"موسمي"};
const num = n => n.toLocaleString("ar-SA-u-nu-arab");
const digits = v => v.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) % 16)).replace("٫", ".");
const nowLocal = () => new Date(Date.now() + 10800000).toISOString().slice(0, 16);

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}
function clean(value, max = 80) {
  requireValue(typeof value === "string" && value.trim() && value.length <= max &&
    !/[\u0000-\u001f\u007f]/.test(value), "أكمل الحقول وتحقق من طول البيانات.");
  return value.trim().normalize("NFC").replace(/\s+/g, " ");
}
const key = v => digits(clean(v, 70)).toUpperCase();
function day(value) {
  const s = digits(clean(value, 10));
  const d = new Date(s + "T00:00:00Z");
  requireValue(/^\d{4}-\d\d-\d\d$/.test(s) && +s.slice(0, 4) &&
    Number.isFinite(+d) && d.toISOString().slice(0, 10) === s, "راجع التاريخ الميلادي.");
  return s;
}
function quantity(value) {
  const s = digits(clean(value, 18));
  requireValue(/^\d{1,10}(\.\d{1,3})?$/.test(s), "أدخل رقمًا غير سالب بحد أقصى ثلاث منازل عشرية.");
  return String(Number(s));
}

export function flags(r){
 const list=[]
 if(+r.soil<+r.low)list.push('الرطوبة منخفضة')
 if(+r.soil>+r.high)list.push('الرطوبة مرتفعة')
 if(+r.tank===0)list.push('الخزان فارغ')
 if(r.pump==='on'&&+r.flow===0)list.push('المضخة تعمل ولا يوجد تدفق')
 if(r.pump==='off'&&+r.flow>0)list.push('تدفق مع توقف المضخة')
 return list
}

export function emptyFile() {
  return { hrbFile: "hrb-farm", version: 2, cycles: [], readings: [], harvests: [], supplies: [], costs: [], labor: [], cameras: [] };
}

// The same rules apply to an individual form and to every row of a local file.
export function add(file, kind, x, now = nowLocal()) {
  requireValue(["cycles","harvests","readings","supplies","costs","labor","cameras"].includes(kind) && x && typeof x === "object",
    "سجل غير متوافق مع حَصاد.");
  const rows = file[kind];
  requireValue(rows.length < 2500, "بلغ هذا السجل ٢٥٠٠ صف. نزّل نسخة قبل بدء سجل جديد.");
  const code = key(x.code);
  const cycle = file.cycles.find(c => c.code === code);
  if (kind === "cycles") {
    requireValue(!cycle, "رمز الموسم مستخدم. اختر رمزًا آخر.");
    const farm = clean(x.farm), field = clean(x.field), crop = clean(x.crop);
    const planted = day(x.planted), expected = day(x.expected);
    requireValue(expected >= planted, "الحصاد المتوقع يسبق الزراعة.");
    requireValue(typeof x.irrigation === "string" && Object.hasOwn(irrigation, x.irrigation) &&
      typeof x.cultivation === "string" && Object.hasOwn(cultivation, x.cultivation), "راجع نوع الزراعة وطريقة الري.");
    rows.push({code, farm, field, crop, planted, expected, irrigation:x.irrigation, cultivation:x.cultivation});
    return;
  }
  requireValue(cycle, "اختر موسمًا مسجلًا أولًا.");
  if (kind === "harvests") {
    const batch = key(x.batch), kg = quantity(x.kg), date = day(x.day);
    requireValue(date >= cycle.planted && date <= now.slice(0, 10), "راجع تاريخ الحصاد بالنسبة للزراعة واليوم.");
    requireValue(+kg > 0 && !rows.some(r => r.code === code && r.batch === batch),
      "يجب أن يكون الوزن موجبًا والدفعة غير مكررة في الموسم.");
    rows.push({code, batch, kg, day:date});
    return;
  }
  if (kind !== "readings") {
    const date = day(x.day), name = clean(x.name);
    requireValue(date >= cycle.planted && date <= now.slice(0,10), "راجع تاريخ السجل وتاريخ بداية الموسم.");
    const row = {code, day:date, name};
    if (kind === "supplies") {
      requireValue(["كجم","لتر","وحدة"].includes(x.unit), "اختر وحدة الجرد.");
      rows.push({...row, unit:x.unit, qty:quantity(x.qty)});
    } else if (kind === "costs") {
      const amount = digits(clean(x.amount, 14));
      requireValue(["مصروف","إيراد"].includes(x.type) && /^\d{1,10}(\.\d{1,2})?$/.test(amount) && +amount > 0,
        "راجع نوع الحركة والمبلغ بالريال والهللة.");
      rows.push({...row, type:x.type, amount});
    } else if (kind === "labor") {
      const workers = quantity(x.workers), hours = quantity(x.hours);
      requireValue(Number.isInteger(+workers) && +workers > 0 && +hours > 0 && +hours <= 24,
        "أدخل عددًا صحيحًا للعمال وساعات عمل لا تتجاوز ٢٤ ساعة.");
      rows.push({...row, workers, hours});
    } else {
      requireValue(/^[\p{L}\p{M}\p{N} _-]+$/u.test(name) && ["واضحة","تحتاج صيانة","لا توجد إشارة"].includes(x.status),
        "أدخل اسم الموقع أو رمز الكاميرا فقط، وراجع حالة الصورة.");
      rows.push({...row, status:x.status});
    }
    return;
  }
  const id = key(x.id), time = digits(clean(x.time, 16)), pump = clean(x.pump, 5);
  requireValue(day(time.slice(0, 10)) >= cycle.planted && /^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(time)
    && time <= now, "راجع وقت القراءة بتوقيت الرياض وتاريخ الزراعة.");
  requireValue(["on","off"].includes(pump), "اختر حالة المضخة.");
  const r = {code, id, time, pump};
  for (const k of ["soil","low","high","tank","capacity","flow"]) r[k] = quantity(x[k]);
  requireValue(+r.low < +r.high && +r.high <= 100 && +r.soil <= 100
    && +r.capacity > 0 && +r.tank <= +r.capacity, "راجع نطاق الرطوبة بين صفر ومئة وسعة الخزان وكمية الماء.");
  requireValue(!rows.some(v => v.code === code && v.id === id && v.time === time),
    "سُجلت قراءة لهذه النقطة في الدقيقة نفسها.");
  rows.push(r);
}

export function restore(data) {
  const next = emptyFile();
  requireValue(data?.hrbFile === next.hrbFile && [1,next.version].includes(data.version), "اختر ملفًا صادرًا من حَصاد.");
  const now = nowLocal();
  for (const kind of Object.keys(next).filter(k => Array.isArray(next[k]))) {
    if (data.version === 1 && !["cycles","readings","harvests"].includes(kind)) {
      requireValue(!Object.hasOwn(data,kind), "إصدار الملف لا يطابق السجلات.");
      continue;
    }
    requireValue(Array.isArray(data[kind]) && data[kind].length <= 2500, "تعذر التحقق من سجلات الملف.");
    for (const row of data[kind]) add(next, kind, row, now);
  }
  return next;
}

// Quantities have already been validated. Sum this season's local draft in halalas.
export function seasonTotals(costs, code) {
  let income = 0, expense = 0;
  for (const row of costs) {
    if (row.code !== code) continue;
    const [whole, fraction = ""] = row.amount.split(".");
    const value = Number(whole) * 100 + Number(fraction.padEnd(2,"0"));
    if (row.type === "إيراد") income += value;
    else expense += value;
  }
  return {income, expense, net:income - expense};
}

function start() {
  const el = id => document.getElementById(id);
  const label = c => [c.farm, c.field, c.crop, c.code].join(" · ");
  const views = {
    cycles: ["إضافة موسم زراعي", "سجل المواسم", ""],
    readings: ["تسجيل قراءة الحقل", "سجل القياسات", "القراءات يدوية. يُقارن كل قياس بحدودك ولا تُرسل أوامر إلى المضخة."],
    harvests: ["تسجيل دفعة حصاد", "سجل الحصاد", "يمكن تسجيل أكثر من دفعة للموسم نفسه."],
    supplies: ["جرد مستلزمات الزراعة", "جرد مخزن المزرعة", "سجّل الكمية الموجودة وقت الجرد."],
    costs: ["حسابات الموسم", "إيرادات الموسم ومصروفاته", "هذه مسودة محلية لحركات الموسم."],
    labor: ["ساعات العمل بالحقل", "سجل عمالة الحقل", "أدخل عدد العاملين في المهمة ومدة عمل كل منهم."],
    cameras: ["فحص كاميرات المزرعة", "سجل فحص الكاميرات", "دوّن حالة الصورة يدويًا بعد معاينتها. لا تُدخل روابط البث أو كلمات المرور."]
  };
  let file = emptyFile(), active = "cycles";
  function message(s = "", bad = false, id = "message") {
    el(id).textContent = s;
    el(id).dataset.bad = bad;
  }
  function card(parent, tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function history() {
    const q = el("search").value.trim().toUpperCase();
    const target = el("entries");
    const cycles = new Map(file.cycles.map(c => [c.code,c]));
    target.replaceChildren();
    const date = {cycles:"planted", readings:"time"}[active] || "day";
    if (active === "costs") {
      const {income,expense,net} = seasonTotals(file.costs,el("selected").value);
      el("balance").textContent = "بالريال للموسم المحدد · الإيرادات " + num(income/100) +
        " · المصروفات " + num(expense/100) + " · الصافي " + num(net/100);
    }
    const rows = [...file[active]].sort((a,b) => b[date].localeCompare(a[date]));
    for (const r of rows) {
      if (active === "costs" && r.code !== el("selected").value) continue;
      const c = cycles.get(r.code);
      if (![label(c), r.id, r.batch, r.name].some(v => v?.toUpperCase().includes(q))) continue;
      const entry = card(target,"article","");
      entry.className = "itemline";
      const details = card(entry,"div","");
      card(details,"strong",label(c));
      if (active === "cycles") {
        card(details,"small",cultivation[c.cultivation] + " · " + irrigation[c.irrigation]);
        card(details,"p","الزراعة " + c.planted + " · الحصاد المتوقع " + c.expected);
        const button = card(entry,"button","تسجيل قراءة");
        button.className = "neutral";
        button.onclick = () => { el("selected").value = c.code; change("readings"); el("point").focus(); };
      } else if (active === "readings") {
        card(details,"small",r.id + " · " + r.time.replace("T"," ") + " · " + irrigation[c.irrigation]);
        card(details,"p","الرطوبة " + num(+r.soil) + "٪ · الماء " + num(+r.tank) + " لتر · التدفق " + num(+r.flow) + " ل/د");
        const warnings = flags(r);
        const status = card(details,"b",warnings.join(" · ") || "ضمن الحدود المدخلة");
        if (warnings.length) status.className = "warn";
      } else if (active === "harvests") {
        card(details,"small","دفعة " + r.batch + " · " + r.day);
        card(details,"b",num(+r.kg) + " كجم");
      } else {
        card(details,"small",r.name + " · " + r.day);
        if (active === "supplies") card(details,"b",num(+r.qty) + " " + r.unit);
        if (active === "costs") card(details,"b",r.type + " · " + num(+r.amount) + " ر.س");
        if (active === "labor") card(details,"b","عدد العمال " + num(+r.workers) + " · لكل عامل " + num(+r.hours) + " ساعة");
        if (active === "cameras") {
          const status = card(details,"b",r.status);
          if (r.status !== "واضحة") status.className = "warn";
        }
      }
    }
    if (!target.children.length) card(target,"p",q ? "لا توجد مطابقة." : "لا توجد سجلات بعد.").className = "emptycopy";
  }
  function render() {
    const {cycles, readings} = file;
    const first = !cycles.length;
    el("fields").textContent = num(new Set(cycles.map(c => JSON.stringify([c.farm,c.field]))).size);
    el("summary").textContent = first ? "ابدأ موسمك الزراعي" : "المواسم المسجّلة " + num(cycles.length);
    el("pointCount").textContent = num(new Set(readings.map(r => JSON.stringify([r.code,r.id]))).size);
    const today = nowLocal().slice(0,10);
    el("countToday").textContent = num(readings.filter(r => r.time.startsWith(today)).length);
    el("flags").textContent = num(readings.filter(r => flags(r).length).length);
    el("save").disabled = first;
    const selected = el("selected").value;
    el("selected").replaceChildren(...cycles.map(c => new Option(label(c), c.code)));
    if (cycles.some(c => c.code === selected)) el("selected").value = selected;
    el("farms").replaceChildren(...[...new Set(cycles.map(c => c.farm))].map(v => new Option(v,v)));
    const blocked = first && active !== "cycles";
    for (const name of Object.keys(views)) el(name).hidden = name !== active || blocked;
    el("cycleChoice").hidden = active === "cycles" || blocked;
    const [heading, title, note] = views[active];
    el("heading").textContent = heading;
    el("history").textContent = title;
    el("hint").hidden = !blocked && !note;
    el("hint").textContent = blocked ? "أضف موسمًا أولًا من الحقول والمواسم." : note;
    history();
  }
  function change(view) {
    active = view;
    for (const button of document.querySelectorAll("[data-view]"))
      button.setAttribute("aria-pressed",String(button.dataset.view === active));
    message();
    el("search").value = "";
    render();
  }
  for (const [id, entries, title] of [["water",irrigation,"اختر الطريقة"],["grow",cultivation,"اختر النوع"]]) {
    el(id).add(new Option(title,""));
    for (const [code,name] of Object.entries(entries)) el(id).add(new Option(name,code));
  }
  function resetTime() {
    el("time").value = nowLocal();
    for (const input of document.querySelectorAll("input[name=day]")) input.value = nowLocal().slice(0,10);
  }
  for (const button of document.querySelectorAll("[data-view]"))
    button.onclick = () => change(button.dataset.view);
  el("search").oninput = history;
  el("selected").onchange = history;
  for (const name of Object.keys(views)) el(name).onsubmit = e => {
    e.preventDefault();
    const row = Object.fromEntries(new FormData(e.target));
    if (name !== "cycles") row.code = el("selected").value;
    try {
      add(file, name, row);
      e.target.reset();
      resetTime();
      el("search").value = "";
      render();
      el("selected").value = key(row.code);
      const warnings = name === "readings" ? flags(file.readings.at(-1)) : [];
      message("أُضيف السجل محليًا. " + warnings.join(" · "),warnings.length > 0);
    } catch (err) { message(err.message,true); }
  };
  el("save").onclick = () => {
    const a = document.createElement("a");
    a.download = "HRB-Farms-" + nowLocal().slice(0,10) + ".json";
    a.href = URL.createObjectURL(new Blob([JSON.stringify(file)],{type:"application/json"}));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href),60000);
  };
  el("load").onclick = () => el("file").click();
  el("file").onchange = async e => {
    const selected = e.target.files[0];
    if (!selected) return;
    e.target.value = "";
    try {
      requireValue(selected.size <= 16 * 1024 * 1024, "حجم الملف يتجاوز ١٦ ميغابايت.");
      const next = restore(JSON.parse(await selected.text()));
      if (file.cycles.length && !confirm("فتح الملف سيستبدل سجل الجلسة الحالي. هل نزّلت نسخة منه وتريد المتابعة؟")) return;
      file = next;
      for (const id of Object.keys(views)) el(id).reset();
      el("selected").replaceChildren();
      resetTime();
      change("cycles");
      message("فُتح الملف محليًا.",false,"fileMessage");
    } catch (err) {
      message(err instanceof SyntaxError ? "تعذّرت قراءة ملف حَصاد." : err.message,true,"fileMessage");
    }
  };
  resetTime();
  render();
}
if (typeof document !== "undefined") start();
