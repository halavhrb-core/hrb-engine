import { useEffect, useState } from "react";
import SiteInvitationQr from "./SiteInvitationQr";
import { trpc } from "@/lib/trpc";
import SiteLiveSession from "./SiteLiveSession";
import {
  commandById,
  validateCommandValues,
  type CommandPlan,
  type CommandReceipt,
  type TenantCommandReply,
} from "@shared/tenant-commands";

export function TenantCommandReceipt({ receipt }: { receipt: CommandReceipt }) {
  const [view, setView] = useState(false);
  const [notice, setNotice] = useState("");
  const invite = receipt.invitePath
    ? window.location.origin + receipt.invitePath
    : "";
  const labels: Record<CommandReceipt["status"], string> = {
    EXECUTED: "نُفذت وتحقق الحفظ",
    READ_ONLY: "قراءة فعلية دون تعديل",
    WAITING_USER: "أُنجز التجهيز وبقي إجراء منك",
    BLOCKED: "متعذر",
    PROCESSING: "بانتظار نتيجة مؤكدة",
    UNVERIFIED: "النتيجة غير متحققة",
  };
  return (
    <article
      className="mt-3 space-y-3 rounded-xl border border-blue-200 bg-white p-3 text-slate-900"
      data-testid="command-receipt"
      dir="rtl"
    >
      <strong>{labels[receipt.status]}</strong>
      <p className="whitespace-pre-wrap text-sm">{receipt.response}</p>
      {receipt.details && (
        <dl className="grid gap-1 text-xs">
          {Object.entries(receipt.details).map(([key, value]) => (
            <div key={key}>
              <dt className="inline font-bold">{key}: </dt>
              <dd className="inline">
                {value === null
                  ? "غير متحقق"
                  : typeof value === "boolean"
                    ? value
                      ? "نعم"
                      : "لا"
                    : String(value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="break-all text-xs">
        رقم العملية: <span dir="ltr">{receipt.actionId}</span>
      </p>
      {receipt.resourceId && (
        <p className="break-all text-xs">
          رقم السجل: <span dir="ltr">{receipt.resourceId}</span>
        </p>
      )}
      {receipt.deduplicated && (
        <p className="text-xs">هذه نتيجة الطلب السابق؛ لم أكرر العملية.</p>
      )}
      {receipt.path && (
        <a
          href={receipt.path}
          className="inline-block rounded-lg border px-3 py-2 text-sm"
        >
          فتح السجل أو الخدمة
        </a>
      )}
      {invite && (
        <div className="space-y-2">
          <SiteInvitationQr url={invite} width={220} />
          <a
            href={invite}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-lg bg-blue-700 px-3 py-2 text-white"
          >
            فتح دعوة جهاز المصدر
          </a>{" "}
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard
                .writeText(invite)
                .then(() => setNotice("نُسخ الرابط"))
                .catch(() => setNotice("تعذر النسخ؛ استخدم فتح الدعوة"))
            }
            className="rounded-lg border px-3 py-2"
          >
            نسخ الدعوة
          </button>
          {typeof navigator.share === "function" && (
            <button
              type="button"
              onClick={() =>
                void navigator
                  .share({ title: "دعوة موقع HRB", url: invite })
                  .catch(() => {})
              }
              className="rounded-lg border px-3 py-2"
            >
              مشاركة الدعوة
            </button>
          )}
          <p className="text-xs">
            الدعوة تستخدم مرة واحدة خلال 15 دقيقة. الإذن على جهاز المصدر مطلوب.
          </p>
        </div>
      )}
      {receipt.liveId && (
        <>
          <button
            type="button"
            className="rounded-lg border px-3 py-2"
            onClick={() => setView(x => !x)}
          >
            المشاهدة داخل المحادثة
          </button>
          {view && <SiteLiveSession id={receipt.liveId} />}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </article>
  );
}
export default function TenantCommandCard({
  plan,
  onResult,
}: {
  plan: CommandPlan;
  onResult: (result: TenantCommandReply) => void;
}) {
  const command = commandById(plan.id);
  // The same commercial choices drive rendering and validation of prefilled plans.
  const definition = command?.id === "capture.start" ? {
    ...command,
    fields: command.fields.map(field => field.key !== "targetType" ? field : {
      ...field,
      options: (field.options ?? []).filter(option =>
        ["factory", "warehouse", "store", "office", "site"].includes(option.value),
      ),
    }),
  } : command;
  const [values, setValues] = useState(plan.values),
    [issues, setIssues] = useState<string[]>([]),
    [sent, setSent] = useState(false),
    [done, setDone] = useState(false);
  const options = trpc.tenantAdvisor.commandOptions.useQuery();
  const execute = trpc.tenantAdvisor.executeCommand.useMutation();
  if (!definition) return null;
  const validate = async () => {
    const checked = validateCommandValues(definition, values);
    if (checked.issues.length) {
      setIssues(checked.issues);
      return;
    }
    setIssues([]);
    setSent(true);
    try {
      const result = await execute.mutateAsync({
        commandId: definition.id,
        values: checked.values,
        requestId: plan.requestId,
        consent: true,
      });
      setDone(true);
      onResult(result);
    } catch {
      setIssues([
        "لم تصل نتيجة مؤكدة. إعادة المحاولة تستخدم رقم الطلب نفسه ولا تكرر العملية. لتغيير البيانات ابدأ طلبًا جديدًا.",
      ]);
    }
  };
  return (
    <section
      className="mt-3 space-y-3 rounded-xl border bg-white p-3 text-slate-900"
      data-testid="command-plan"
      dir="rtl"
    >
      <h3 className="font-bold">{definition.label} — تنفيذ من المحادثة</h3>
      <p className="text-xs">
        لن تُفترض أرقام غير مذكورة.{" "}
        {definition.writes
          ? "زر التنفيذ يفوض هذه العملية وحدها بصلاحيات حسابك."
          : "تقرير للقراءة فقط."}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {definition.fields.map(field => {
          const entries =
            field.options ??
            (field.reference
              ? (field.reference === "site"
                  ? options.data?.sites
                  : options.data?.warehouses
                )?.map(r => ({ value: String(r.id), label: r.name }))
              : undefined);
          return (
            <label className="block text-sm" key={field.key}>
              {field.label}
              {field.required ? " *" : ""}
              {field.type === "select" ? (
                <select
                  aria-label={field.label}
                  disabled={sent || done}
                  value={values[field.key] ?? ""}
                  onChange={e =>
                    setValues(v => ({ ...v, [field.key]: e.target.value }))
                  }
                  className="mt-1 block w-full rounded-lg border p-2"
                >
                  <option value="">اختر</option>
                  {entries?.map(entry => (
                    <option key={entry.value} value={entry.value}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label={field.label}
                  type={field.type === "date" ? "date" : "text"}
                  inputMode={field.type === "number" ? "decimal" : undefined}
                  disabled={sent || done}
                  value={values[field.key] ?? ""}
                  maxLength={500}
                  onChange={e =>
                    setValues(v => ({ ...v, [field.key]: e.target.value }))
                  }
                  className="mt-1 block w-full rounded-lg border p-2"
                />
              )}
              {field.reference && entries?.length === 0 && (
                <span className="text-xs text-amber-800">
                  لا يوجد سجل متاح؛ اطلب إنشاء{" "}
                  {field.reference === "site" ? "موقع" : "مستودع"} من المحادثة
                  أولًا.
                </span>
              )}
            </label>
          );
        })}
      </div>
      {options.isError && (
        <p role="alert">
          تعذر التحقق من صلاحيات العملية أو تحميل المواقع. لم تُنفذ العملية.
        </p>
      )}
      {issues.length > 0 && (
        <p role="alert" className="text-sm text-red-700">
          {issues.join("، ")}
        </p>
      )}
      <button
        type="button"
        disabled={
          done ||
          execute.isPending ||
          options.isLoading ||
          !options.data?.available.includes(definition.id)
        }
        onClick={() => void validate()}
        className="rounded-lg bg-blue-700 px-4 py-3 text-white disabled:opacity-50"
      >
        {done
          ? "استُلمت نتيجة الطلب"
          : execute.isPending
            ? "تنفيذ العملية…"
            : sent
              ? "استعادة نتيجة الطلب نفسه"
              : "تنفيذ الآن"}
      </button>
    </section>
  );
}
