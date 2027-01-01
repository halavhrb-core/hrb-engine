import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Bot,
  Camera,
  Check,
  ChevronLeft,
  ClipboardCheck,
  FileText,
  Images,
  Layers,
  Play,
  ExternalLink,
  Puzzle,
  Video,
  X,
} from "lucide-react";
import { captureNativePhotoFile, hasNativeCamera } from "@/lib/nativeRuntime";
import { EliasToolsContext, type EliasMission } from "./EliasToolsContext";
import EliasGoogle, { GeminiDiagnostics } from "./EliasGoogle";
import EliasGoogleSetup from "./EliasGoogleSetup";
import EliasOperations from "./EliasOperations";
import EliasAttachment from "./EliasAttachment";
import EliasDictation from "./EliasDictation";

const titles = {
  add: "إضافة",
  permissions: "المكوّنات والربط",
  agents: "الوكيل المخصص",
  skills: "المهارات",
  ops: "تنفيذ ومتابعة",
  plugins: "المكوّنات والربط",
  audit: "فحص المهمة",
  voice: "الإملاء الصوتي",
  review: "مراجعة المرفق",
};
export type Panel = keyof typeof titles;
const sources = [
  { id: "camera", title: "الكاميرا", Icon: Camera },
  { id: "photos", title: "الصور", Icon: Images },
  { id: "video", title: "الفيديو", Icon: Video },
  { id: "file", title: "الملفات", Icon: FileText },
] as const;
const actions = [
  { id: "plugins", Icon: Puzzle },
  { id: "skills", Icon: Layers },
  { id: "agents", Icon: Bot },
  { id: "audit", Icon: ClipboardCheck },
  { id: "ops", Icon: Play },
] as const;
const row =
  "flex w-full min-h-12 items-center gap-3 rounded-xl px-2 py-2 text-start text-sm hover:bg-slate-800 focus-visible:outline-teal-200";
const primary =
  "min-h-11 w-full rounded-xl bg-teal-200 px-3 py-2 text-sm font-bold text-slate-950 disabled:opacity-50";

function skillName(mission: EliasMission) {
  return mission.agentId === "coordinator" ? "تنسيق الوكلاء" : mission.name.replace(/^وكيل\s+/, "");
}

// Both entry points open the same sheet, including the shortcut under "+".
function destination(id: Panel): Panel {
  return id === "plugins" ? "permissions" : id;
}

export function ownerAccessLost(error: unknown) {
  const code = (error as { data?: { code?: string } } | null)?.data?.code;
  return code === "UNAUTHORIZED" || code === "FORBIDDEN";
}

export default function EliasActions({
  initial,
  onClose,
  remaining,
  onInsert,
  selected,
  onSelect,
  hasDraft,
  onDenied,
}: {
  initial: Panel;
  onClose: () => void;
  remaining: number;
  onInsert: (text: string) => void;
  selected: string;
  onSelect: (id: string, suggestion?: string) => void;
  hasDraft: boolean;
  onDenied: () => void;
}) {
  const tools = useContext(EliasToolsContext);
  const modal = useRef<HTMLDialogElement>(null);
  const [panel, setPanel] = useState(() => destination(initial));
  const [previous, setPrevious] = useState<{ panel: Panel; filter: string }[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState("");
  const [mission, setMission] = useState("");
  const [result, setResult] = useState("");
  const [pending, setPending] = useState(false);
  const [filter, setFilter] = useState("");
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    const dialog = modal.current;
    if (dialog) {
      dialog.scrollTop = 0;
      dialog.querySelector("h3")?.focus({ preventScroll: true });
    }
  }, [panel]);

  function show(next: Panel, back = false) {
    next = destination(next);
    if (panel === next) return;
    if (previous.at(-1)?.panel === next) back = true;
    setPrevious(history => back ? history.slice(0, -1) : [...history, { panel, filter }]);
    setProblem("");
    setResult("");
    setFilter(back ? previous[previous.length - 1]?.filter ?? "" : "");
    setFile(null);
    setPanel(next);
  }
  function review(value: File) {
    show("review");
    setFile(value);
  }
  async function takePhoto() {
    try {
      const photo = await captureNativePhotoFile("elias");
      if (photo && modal.current?.open) review(photo);
    } catch {
      setProblem("تعذّر فتح الكاميرا. تحقّق من الإذن أو اختر صورة محفوظة.");
    }
  }
  async function checkMission() {
    if (!tools || pending || !mission) return;
    setProblem("");
    setResult("");
    setPending(true);
    try {
      const summary = await tools.audit(mission);
      setResult(summary);
    } catch (error) {
      if (ownerAccessLost(error)) onDenied();
      else setProblem("تعذّر فحص المهمة. راجع سجل المهام قبل تكرار الفحص.");
    } finally {
      setPending(false);
    }
  }
  const agents = [{ id: "", name: "إلياس", detail: "محادثة المالك الخاصة" }, ...(tools?.agents ?? [])].filter(
    (agent) => (agent.name + " " + agent.detail).includes(filter.trim()),
  );
  const skills = (tools?.missions ?? []).flatMap(item => {
    const specialist = tools?.agents.find(agent => agent.id === item.agentId);
    if (!specialist) return [];
    const title = skillName(item);
    if (!(title + " " + item.detail + " " + specialist.name).includes(filter.trim())) return [];
    return [{ item, title, specialist }];
  });
  const selectedMission = tools?.missions.find(item => item.id === mission);
  const assigned = tools?.agents.find(item => item.id === selectedMission?.agentId);
  return (
    <dialog
      dir="rtl"
      ref={modal}
      aria-labelledby="elias-panel-title"
      className={`fixed inset-x-0 top-auto bottom-0 m-auto max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl backdrop:bg-black/70 sm:inset-y-0 sm:rounded-3xl [overflow-wrap:anywhere] ${panel === "ops" ? "max-w-2xl" : "max-w-md"}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <header className="sticky top-0 z-10 flex items-center gap-2 bg-slate-900 py-2">
          {previous.length > 0 && !pending && (
            <button
              type="button"
              aria-label="رجوع"
              className="grid size-11 place-items-center"
              onClick={() => show(previous[previous.length - 1]!.panel, true)}
            >
              <ArrowRight size={20} />
            </button>
          )}
          <h3 tabIndex={-1} id="elias-panel-title" className="flex-1 text-base font-semibold outline-none">
            {titles[panel]}
          </h3>
          <button
            type="button"
            aria-label="إغلاق"
            className="grid size-11 place-items-center rounded-full text-slate-300 hover:bg-slate-800"
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </header>
        {problem && (
          <p role="alert" className="mb-2 text-sm text-amber-200">
            {problem}
          </p>
        )}
        {panel === "add" && (
          <>
            <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-4">
              {sources.map(({ id, title, Icon }) => (
                <div key={id}>
                  <button
                    type="button"
                    className="flex min-h-20 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-800/70 text-sm font-medium hover:border-teal-300"
                    onClick={() => {
                      if (id === "camera" && hasNativeCamera()) void takePhoto();
                      else document.getElementById("elias-" + id)?.click();
                    }}
                  >
                    <Icon className="text-teal-200" size={23} />
                    {title}
                  </button>
                  <input
                    hidden
                    id={"elias-" + id}
                    type="file"
                    aria-label={title}
                    accept={id === "file" ? ".pdf,.txt,.csv,.md,image/*,video/*" : id === "video" ? "video/*" : "image/*"}
                    capture={id === "camera" ? "environment" : undefined}
                    onChange={(event) => {
                      const value = event.target.files?.[0];
                      event.target.value = "";
                      if (value) review(value);
                    }}
                  />
                </div>
              ))}
            </div>
            <p className="my-3 text-xs leading-5 text-slate-300">عدّل الصور وشارك الملفات من جهازك. يصل إلى إلياس فقط النص الذي تختاره وترسله.</p>
            <div className="divide-y divide-slate-800 border-t border-slate-800">
              {actions.map(({ id, Icon }) => (
                <button type="button" key={id} className={row} onClick={() => show(id)}>
                  <Icon size={20} className="text-slate-300" />
                  <span className="flex-1">{titles[id]}</span>
                  <ChevronLeft size={17} className="text-slate-400" />
                </button>
              ))}
            </div>
          </>
        )}
        {panel === "review" && file && (
          <EliasAttachment file={file} remaining={remaining} onInsert={onInsert} onDiscard={onClose} />
        )}
        {panel === "voice" && <EliasDictation onInsert={onInsert} remaining={remaining} />}
        {panel === "ops" && (
          <div className="space-y-3">
            <EliasOperations onDenied={onDenied} onManage={() => show("permissions")} />
            <details className="rounded-2xl border border-slate-700 px-3 text-sm">
              <summary className="min-h-11 cursor-pointer py-3 font-semibold">إعدادات الخدمات للمالك</summary>
              <div className="space-y-3 pb-3">
                <GeminiDiagnostics onDenied={onDenied} />
                <h4 className="font-semibold">إعداد Google في مَدار</h4>
                <EliasGoogleSetup />
                {tools?.canConfigureAI && (
                  <a href="/settings/ai-providers" className={row}>
                    إعدادات مزوّدي الذكاء <ExternalLink aria-hidden size={15} />
                  </a>
                )}
              </div>
            </details>
          </div>
        )}
        {panel === "skills" && (
          <>
            <p className="mb-3 text-sm leading-6 text-slate-300">
              اختر مهارة لتجهيز سؤال للمختص أو لفحص ملفاتها. تبقى مسودتك كما هي، ولن يُرسل شيء تلقائيًا.
            </p>
            <input type="search" aria-label="بحث عن مهارة" placeholder="ابحث عن مهارة أو مختص…"
              className="mb-2 min-h-11 w-full rounded-xl bg-slate-950 px-3 text-base"
              value={filter} onChange={event => setFilter(event.target.value)} />
            {skills.map(({ item, title, specialist }) => (
              <div key={item.id} className="border-b border-slate-700 py-3 last:border-0">
                <p className="font-bold text-white">{title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-300">{item.detail}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-xl bg-teal-200 px-3 py-1.5 text-sm font-semibold text-slate-950"
                    aria-label={"سؤال " + specialist.name}
                    onClick={() => onSelect(specialist.id, "ما الذي تثبته مصادر مَدار عن " + title + "؟")}>
                    <Bot aria-hidden size={17} className="shrink-0" />سؤال المختص
                  </button>
                  <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-600 px-3 text-sm text-teal-100"
                    aria-label={"فحص مصادر " + title}
                    onClick={() => { setMission(item.id); show("audit"); }}>
                    <ClipboardCheck aria-hidden size={17} />فحص المهمة
                  </button>
                  {["integrations", "deployment", "onboarding", "ai-automation"].includes(item.id) && (
                    <button type="button" className={row + " text-teal-100"} onClick={() => show("ops")}>
                      <Play aria-hidden size={16} />فتح فحص الربط والنشر
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!skills.length && <p role="status" className="py-3 text-sm">{filter ? "لا توجد مهارة مطابقة." : "لا توجد مهارة مرتبطة بمختص متاح حاليًا."}</p>}
          </>
        )}
        {panel === "agents" && (
          <>
            <input
              type="search"
              aria-label="بحث عن وكيل"
              className="mb-2 min-h-11 w-full rounded-xl bg-slate-950 px-3 text-base"
              placeholder="ابحث عن مختص…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            {agents.map((agent) => (
              <button
                key={agent.id}
                type="button"
                className={row}
                aria-pressed={selected === agent.id}
                onClick={() => onSelect(agent.id)}
              >
                <Bot size={20} className="shrink-0 text-teal-200" />
                <span className="flex-1 font-semibold">
                  {agent.name}
                  <small className="block text-xs leading-5 font-normal text-slate-300">{agent.detail}</small>
                </span>
                {selected === agent.id && <Check size={18} className="shrink-0 text-teal-300" />}
              </button>
            ))}
            {!tools?.agents.length && <p className="py-3 text-sm">لا يوجد مختص متاح حاليًا.</p>}
            {!agents.length && <p role="status">لا يوجد تطابق.</p>}
          </>
        )}
        {panel === "audit" && (
          <div className="space-y-3 text-sm leading-6">
            <p>اختر مهمة مسجّلة لفحص مصادرها وتسجيل نتيجة الفحص دون تنفيذ المهمة.</p>
            {tools?.missions.length ? (
              <>
                <select
                  aria-label="المهمة"
                  disabled={pending}
                  value={mission}
                  className="min-h-12 w-full rounded-xl bg-slate-800 px-3 text-base text-white"
                  onChange={(event) => {
                    setMission(event.target.value);
                    setResult("");
                    setProblem("");
                  }}
                >
                  <option value="">اختر المهمة</option>
                  {tools.missions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <p>{selectedMission?.detail}</p>
                <button
                  type="button"
                  className={primary}
                  disabled={!mission || pending}
                  onClick={() => void checkMission()}
                >
                  {pending ? "جارٍ الفحص…" : "فحص المصادر"}
                </button>
                {result && (
                  <div role="status" className="space-y-1 rounded-xl bg-slate-950 p-3">
                    {result.split("\n").map((line, i) => line.startsWith("إيصال الفحص ") ? (
                      <p key={i} className="pt-2 text-teal-100">إيصال الفحص
                        <bdi dir="ltr" className="block select-all break-all text-xs">{line.slice("إيصال الفحص ".length)}</bdi>
                      </p>
                    ) : <p key={i}>{line}</p>)}
                  </div>
                )}
                {selectedMission && assigned && (
                  <button type="button" className={row} disabled={pending}
                    onClick={() => onSelect(assigned.id, "ما الذي تثبته مصادر مَدار عن " + skillName(selectedMission) + "؟")}>
                    <Bot size={18} aria-hidden className="text-teal-200" />
                    سؤال مختص المهمة
                  </button>
                )}
              </>
            ) : (
              <p>لا توجد مهام متاحة للفحص حاليًا.</p>
            )}
          </div>
        )}
        {panel === "permissions" && (
          <EliasGoogle onInsert={onInsert} remaining={remaining} onDenied={onDenied} hasDraft={hasDraft} />
        )}
      </div>
    </dialog>
  );
}
