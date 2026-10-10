import { useState } from "react";
import { trpc } from "@/lib/trpc";

export default function DocApprovals() {
  const requests = trpc.system.signatureRequests.useQuery(undefined, { retry: 1 });
  const [title, setTitle] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [documentReference, setDocumentReference] = useState("");

  const create = trpc.system.createSignatureDraft.useMutation({
    async onSuccess() {
      setTitle("");
      setRecipientName("");
      setRecipientEmail("");
      setDocumentReference("");
      await requests.refetch();
    },
  });

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">موافقات وتوقيعات المستندات</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          إنشاء المسودة وحفظها حقيقي داخل المؤسسة، أما الإرسال والتوقيع الخارجي فلا يتمان دون مزود معتمد.
        </p>
      </header>

      <section className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-2">
        <label className="text-sm font-medium md:col-span-2">
          عنوان الطلب
          <input value={title} onChange={(event) => setTitle(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3" />
        </label>
        <label className="text-sm font-medium">
          اسم المستلم
          <input value={recipientName} onChange={(event) => setRecipientName(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3" />
        </label>
        <label className="text-sm font-medium">
          بريد المستلم
          <input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3" />
        </label>
        <label className="text-sm font-medium md:col-span-2">
          مرجع المستند
          <input value={documentReference} onChange={(event) => setDocumentReference(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3" />
        </label>
        <button
          type="button"
          onClick={() => create.mutate({
            title: title.trim(),
            recipientName: recipientName.trim() || undefined,
            recipientEmail: recipientEmail.trim() || undefined,
            documentReference: documentReference.trim() || undefined,
          })}
          disabled={create.isPending || title.trim().length < 2}
          className="min-h-11 rounded-lg bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50 md:col-span-2"
        >
          حفظ مسودة الموافقة
        </button>
        {create.isError ? <p className="text-sm text-red-700 md:col-span-2">تعذر حفظ المسودة.</p> : null}
      </section>

      {requests.isLoading ? <p>جارٍ تحميل الطلبات…</p> : null}
      {requests.isError ? <p className="text-red-700">تعذر تحميل طلبات الموافقة.</p> : null}

      {!requests.isLoading && !requests.isError && (requests.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد طلبات توقيع أو موافقة حتى الآن.
        </p>
      ) : null}

      <section className="space-y-3">
        {(requests.data ?? []).map((row: any) => (
          <article key={row.id} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold">{row.title}</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.recipient_name || "دون مستلم"} · {row.recipient_email || "دون بريد"}
                </p>
              </div>
              <span className="rounded-full border px-3 py-1 text-xs">{row.status}</span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">مرجع المستند: {row.document_reference || "غير محدد"}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
