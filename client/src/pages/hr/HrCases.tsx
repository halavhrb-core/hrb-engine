import { useRef, useState, type FormEvent } from "react";
import { trpc } from "@/lib/trpc";
import {
  createCaseSchema, hrCaseLabels, updateCaseSchema,
  type HrCaseKind, type HrCaseRow, type UpdateCase,
} from "@shared/hrCase";

const control = "block mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3";
const button = "min-h-11 rounded-lg border border-border px-4 text-sm font-semibold disabled:opacity-50";
const primary = button + " bg-primary text-primary-foreground";
const value = (data: FormData, key: string) => String(data.get(key) ?? "").trim();

export default function HrCases({kind}: {kind: HrCaseKind}) {
  const labels = hrCaseLabels[kind];
  const [archived,setArchived] = useState(false);
  const [page,setPage] = useState(0);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [editing,setEditing] = useState<{id:string; action:"complete"|"cancel"} | null>(null);
  const request = useRef<{body:string; id:string} | null>(null);
  const utils = trpc.useUtils();
  const list = trpc.hr.cases.list.useQuery({kind,archived,page}, {
    retry:false, gcTime:0, refetchOnMount:"always", refetchOnWindowFocus:false, refetchOnReconnect:false,
  });
  const create = trpc.hr.cases.create.useMutation({retry:false});
  const advance = trpc.hr.cases.advance.useMutation({retry:false});
  const busy = create.isPending || advance.isPending;
  const recruitment = kind === "recruitment";

  async function refresh(text:string) {
    setEditing(null);
    setMessage(text);
    await utils.hr.cases.list.invalidate();
  }
  function add(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(""); setMessage("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const fields = {kind, title:value(data,"title"),scheduledOn:value(data,"scheduledOn"),
      candidateRef:recruitment ? value(data,"reference") : null,
      employeeNo:recruitment ? null : value(data,"reference")};
    const body = JSON.stringify(fields);
    if (request.current?.body !== body) request.current = {body,id:crypto.randomUUID()};
    const parsed = createCaseSchema.safeParse({...fields,requestId:request.current.id});
    if (!parsed.success) return setError("تحقق من المرجع والعنوان والتاريخ المدخل.");
    create.mutate(parsed.data,{
      onSuccess: result => {
        form.reset(); request.current = null; setPage(0);
        void refresh(result.replayed ? "سبق حفظ هذا الملف." : "حُفظ الملف.");
      },
      onError: e => setError(e.message || "تعذّر حفظ الملف."),
    });
  }
  function step(row:HrCaseRow, action:UpdateCase["action"], data = new FormData()) {
    if (busy) return;
    setError(""); setMessage("");
    const parsed = updateCaseSchema.safeParse({
      kind, id:row.id, revision:row.revision, action,
      note:value(data,"note") || null, recommendation:value(data,"recommendation") || null,
      score:data.has("score") ? Number(data.get("score")) : null,
      minutes:data.has("minutes") ? Number(data.get("minutes")) : null,
    });
    if (!parsed.success) return setError("أكمل بيانات النتيجة وتحقق من القيم.");
    advance.mutate(parsed.data,{
      onSuccess: () => { void refresh(action === "start" ? "بدأت المتابعة." : "انتقل الملف إلى الأرشيف."); },
      onError: e => setError(e.message || "تعذّر تحديث الملف."),
    });
  }
  const rows = list.data?.items ?? [];
  return <main dir="rtl" className="mx-auto max-w-5xl space-y-5 p-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{labels.heading}</h1>
      <button className={button} disabled={busy || list.isFetching} onClick={() => {setEditing(null); void list.refetch();}}>تحديث</button>
    </header>
    <nav className="flex gap-2" aria-label="نطاق العرض">
      {[false,true].map(flag => <button key={String(flag)} aria-pressed={archived === flag}
        className={archived === flag ? primary : button} disabled={busy}
        onClick={() => {setArchived(flag); setPage(0); setEditing(null); setMessage(""); setError("");}}>
        {flag ? "الأرشيف" : "المتابعة"}</button>)}
    </nav>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {message && <p role="status">{message}</p>}
    {list.isError ? <p role="alert" className="rounded-lg border p-4">تعذّر تحميل الملفات. {list.error.message}</p>
      : !list.data || list.isFetching ? <p role="status">جارٍ تحميل الملفات…</p> : <>
      {!archived && <form className="rounded-xl border bg-card p-4" onSubmit={add}>
        <fieldset disabled={busy} className="grid items-end gap-3 md:grid-cols-4">
          <legend className="mb-3 font-bold">ملف جديد</legend>
          <label>{recruitment ? "مرجع المرشح الداخلي" : "الرقم الوظيفي"}
            <input name="reference" className={control} required minLength={recruitment ? 2 : 1} maxLength={64} autoComplete="off" /></label>
          <label>{labels.subject}<input name="title" className={control} required minLength={2} maxLength={160}/></label>
          <label>الموعد<input name="scheduledOn" type="date" className={control} required min="1900-01-01"/></label>
          <button className={primary}>حفظ الملف</button>
        </fieldset>
        {recruitment && <p className="mt-3 text-sm text-muted-foreground">
          استخدم مرجع الطلب الداخلي وتجنّب أرقام الهوية. التوصية لا تنشئ موظفًا أو عقدًا.
        </p>}
      </form>}
      {!rows.length && <p className="rounded-xl border border-dashed p-6 text-center">لا توجد ملفات في هذه الصفحة.</p>}
      {rows.map(row => <article className="space-y-3 rounded-xl border bg-card p-4" key={row.id}>
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="font-bold">{row.title}</h2>
          <span>{({open:"جديد", started:labels.started, completed:labels.completed, cancelled:"ملغى"})[row.phase]}</span>
        </div>
        <p className="flex flex-wrap gap-4"><span>{recruitment ? row.candidateRef : [row.employeeNo,row.employeeName].filter(Boolean).join(" · ")}</span>
          <time dateTime={row.scheduledOn}>{row.scheduledOn}</time></p>
        {row.score !== null && <p>التقييم {row.score} من 5</p>}
        {row.minutes !== null && <p>مدة الحضور {row.minutes} دقيقة</p>}
        {row.recommendation && <p>{row.recommendation === "shortlist" ? "مرشح للقائمة المختصرة" : "لم يُرشّح"}</p>}
        {row.note && <p className="break-words">{row.note}</p>}
        {!archived && (editing?.id === row.id ?
          <form onSubmit={e => {e.preventDefault(); step(row, editing.action, new FormData(e.currentTarget));}}>
            <fieldset disabled={busy} className="space-y-3">
              {editing.action === "complete" && (recruitment ?
                <label>توصية المقابلة<select required name="recommendation" defaultValue="" className={control}>
                  <option value="" disabled>اختر التوصية</option><option value="shortlist">القائمة المختصرة</option><option value="decline">عدم الترشيح</option>
                </select></label> : kind === "performance" ?
                <label>التقييم من 1 إلى 5<input name="score" type="number" min={1} max={5} required className={control}/></label> :
                <label>دقائق الحضور<input name="minutes" type="number" min={1} max={60000} required className={control}/></label>)}
              <label>{editing.action === "cancel" ? "سبب الإلغاء" : "ملاحظات النتيجة"}
                <textarea className={control} name="note" required minLength={2} maxLength={500}/></label>
              <div className="flex gap-2"><button className={primary}>{editing.action === "cancel" ? "تأكيد الإلغاء" : "حفظ النتيجة"}</button>
                <button className={button} type="button" onClick={() => setEditing(null)}>رجوع</button></div>
            </fieldset>
          </form> :
          <div className="flex flex-wrap gap-2">
            {row.phase === "open" && <button disabled={busy} className={primary} onClick={() => step(row,"start")}>{labels.start}</button>}
            {row.phase === "started" && <button disabled={busy} className={primary} onClick={() => setEditing({id:row.id,action:"complete"})}>{labels.finish}</button>}
            <button disabled={busy} className={button} onClick={() => setEditing({id:row.id,action:"cancel"})}>إلغاء الملف</button>
          </div>)}
      </article>)}
      {(page > 0 || list.data.more) && <div className="flex items-center gap-3">
        <button className={button} disabled={!page || busy} onClick={() => {setEditing(null);setPage(p=>p-1);}}>السابق</button>
        <span>صفحة {page+1}</span>
        <button className={button} disabled={!list.data.more || busy} onClick={() => {setEditing(null);setPage(p=>p+1);}}>التالي</button>
      </div>}
    </>}
  </main>;
}
