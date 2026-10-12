import { type ReactNode, useMemo, useState } from "react";
import { ClipboardList, LockKeyhole, ShieldCheck, WalletCards } from "lucide-react";
import { trpc } from "@/lib/trpc";
import RetailClosurePanel from "./RetailClosurePanel";
import RetailPartnerAccessPanel from "./RetailPartnerAccessPanel";
import RetailUnifiedReadinessPanel from "./RetailUnifiedReadinessPanel";
import RetailVisualControlPanel from "./RetailVisualControlPanel";

const operationalRoles = {
  BRANCH_OPERATOR: { label: "قائد تشغيل فرع", actions: ["BRANCH_OPERATIONS_READ"] },
  CASHIER_BUYER: { label: "كاشير ومندوب مشتريات", actions: ["BRANCH_OPERATIONS_READ", "REQUEST_PURCHASE", "RECEIVE_PURCHASE", "DECLARE_SHIFT_CLOSE"] },
  SHIFT_REVIEWER: { label: "مراجع إقفال وردية", actions: ["BRANCH_OPERATIONS_READ", "REVIEW_SHIFT_CLOSE"] },
  CENTRAL_ACCOUNTANT: { label: "محاسب مركزي", actions: ["MATCH_INVOICE", "REQUEST_PAYMENT"] },
  DATA_REVIEWER: { label: "مراجع استثناءات", actions: ["REVIEW_DATA_EXCEPTION"] },
  STOCK_AUDITOR: { label: "مراجع جرد", actions: ["BRANCH_OPERATIONS_READ", "REVIEW_STOCK"] },
} as const;

type OperationalRole = keyof typeof operationalRoles;

function Card({ title, children, tone = "default" }: { title: string; children: ReactNode; tone?: "default" | "owner" | "warning" }) {
  const style = tone === "owner" ? "border-slate-800 bg-slate-950 text-white" : tone === "warning" ? "border-amber-200 bg-amber-50" : "border-border bg-card";
  return <section className={`rounded-2xl border p-5 shadow-sm ${style}`}><h2 className="font-black">{title}</h2>{children}</section>;
}

export default function RetailOperationsPage() {
  const closureId = new URLSearchParams(window.location.search).get("closure") ?? "";
  const workspace = trpc.retailOperationalControls.myWorkspace.useQuery();
  const roles = useMemo(() => new Set((workspace.data ?? []).map((scope: any) => scope.role_key)), [workspace.data]);
  const cashier = roles.has("CASHIER_BUYER"); const accountant = roles.has("CENTRAL_ACCOUNTANT"); const owner = roles.has("OWNER");
  const [reason, setReason] = useState(""); const [description, setDescription] = useState(""); const [quantity, setQuantity] = useState("1"); const [cost, setCost] = useState("0");
  const [receiptRequestId, setReceiptRequestId] = useState(""); const [supplierInvoiceRef, setSupplierInvoiceRef] = useState("");
  const [receiptQuantities, setReceiptQuantities] = useState<Record<number, string>>({}); const [receiptCosts, setReceiptCosts] = useState<Record<number, string>>({});
  const [receiptIdempotencyKey, setReceiptIdempotencyKey] = useState(() => crypto.randomUUID());
  const [memberOpenId, setMemberOpenId] = useState(""); const [assignedRole, setAssignedRole] = useState<OperationalRole>("CASHIER_BUYER"); const [assignedBranch, setAssignedBranch] = useState(""); const [assignedDrawer, setAssignedDrawer] = useState("");
  const myRequests = trpc.retailPurchaseWorkflow.listMyPurchaseRequests.useQuery(undefined, { enabled: cashier });
  const receiptContext = trpc.retailPurchaseWorkflow.getMyPurchaseReceiptContext.useQuery({ requestId: receiptRequestId }, { enabled: cashier && !!receiptRequestId });
  const receipts = trpc.retailPurchaseWorkflow.listReceiptsForMatching.useQuery(undefined, { enabled: accountant });
  const myApprovals = trpc.retailOperationalControls.listMyAuthorizations.useQuery(undefined, { enabled: cashier || accountant });
  const ownerQueue = trpc.retailOperationalControls.listOwnerAuthorizationQueue.useQuery(undefined, { enabled: owner });
  const members = trpc.retailOperationalControls.listTenantMembers.useQuery(undefined, { enabled: owner });
  const grantScope = trpc.retailOperationalControls.grantScope.useMutation({ onSuccess: () => void Promise.all([workspace.refetch(), members.refetch()]) });
  const createRequest = trpc.retailPurchaseWorkflow.createPurchaseRequest.useMutation({ onSuccess: () => void Promise.all([myRequests.refetch(), myApprovals.refetch()]) });
  const recordReceipt = trpc.retailPurchaseWorkflow.recordGoodsReceipt.useMutation({
    onSuccess: () => {
      setReceiptQuantities({}); setReceiptCosts({}); setSupplierInvoiceRef(""); setReceiptIdempotencyKey(crypto.randomUUID());
      void Promise.all([myRequests.refetch(), receiptContext.refetch()]);
    },
  });
  const decide = trpc.retailOperationalControls.decideAuthorization.useMutation({ onSuccess: () => void ownerQueue.refetch() });
  const match = trpc.retailPurchaseWorkflow.matchGoodsReceipt.useMutation({ onSuccess: () => void receipts.refetch() });
  const cashierScope = (workspace.data ?? []).find((scope: any) => scope.role_key === "CASHIER_BUYER");

  const assignOperationalRole = async () => {
    if (!memberOpenId || (assignedRole !== "CENTRAL_ACCOUNTANT" && !assignedBranch)) return;
    const details = operationalRoles[assignedRole];
    await grantScope.mutateAsync({
      userOpenId: memberOpenId, roleKey: assignedRole, permittedActions: [...details.actions],
      branchId: assignedRole === "CENTRAL_ACCOUNTANT" ? undefined : Number(assignedBranch),
      cashDrawerRef: assignedRole === "CASHIER_BUYER" ? assignedDrawer.trim() : undefined,
      expiresInDays: 90,
    });
    setMemberOpenId(""); setAssignedDrawer("");
  };

  const submitPurchase = async () => {
    if (!cashierScope || !reason.trim() || !description.trim()) return;
    await createRequest.mutateAsync({
      branchId: Number(cashierScope.branch_id), warehouseId: cashierScope.warehouse_id ? Number(cashierScope.warehouse_id) : undefined,
      reason: reason.trim(), lines: [{ description: description.trim(), quantity: Number(quantity), expectedUnitCost: Number(cost) }],
    });
    setReason(""); setDescription(""); setQuantity("1"); setCost("0");
  };

  const submitReceipt = async () => {
    if (!receiptRequestId || !supplierInvoiceRef.trim() || !receiptContext.data) return;
    const lines = (receiptContext.data.lines ?? [])
      .map((line: any) => {
        const requestLineId = Number(line.line_id);
        const quantityNow = Number(receiptQuantities[requestLineId] ?? 0);
        const actualUnitCost = Number(receiptCosts[requestLineId] ?? line.expected_unit_cost ?? 0);
        return { requestLineId, quantity: quantityNow, actualUnitCost };
      })
      .filter(line => Number.isFinite(line.quantity) && line.quantity > 0);
    if (lines.length === 0) return;
    await recordReceipt.mutateAsync({
      requestId: receiptRequestId,
      supplierInvoiceRef: supplierInvoiceRef.trim(),
      idempotencyKey: receiptIdempotencyKey,
      lines,
    });
  };

  if (workspace.isLoading) return <main className="mx-auto max-w-5xl p-6" dir="rtl"><p className="text-sm text-muted-foreground">جارٍ التحقق من نطاق عملك…</p></main>;
  if (workspace.error || (workspace.data?.length ?? 0) === 0) return <main className="mx-auto max-w-5xl p-6" dir="rtl"><Card title="لا توجد صلاحية تشغيل مفعلة" tone="warning"><p className="mt-2 text-sm leading-6">لا تعرض HRB بيانات فرع أو صندوق أو موافقة بالافتراض. يطلب الحساب تفويضاً فردياً من مالك المنشأة، محدداً بالدور والفرع والوردية والصندوق والمدة.</p></Card></main>;

  return <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-6" dir="rtl">
    <header className="rounded-3xl bg-slate-950 p-6 text-white md:p-8"><p className="text-xs font-bold text-blue-200">تشغيل السوبرماركت المقيد</p><h1 className="mt-2 text-2xl font-black md:text-3xl">شاشة السيادة التشغيلية الواحدة</h1><p className="mt-3 max-w-3xl text-sm leading-7 text-slate-200">الجلسة والمصادر والفرق والجرد والمطابقة والكاميرات والمطورون والإقفال في عنوان واحد. هذه شاشة اختصاصك فقط؛ لا تظهر لك صلاحيات أو هوية اعتماد خارج دورك.، ولا تُعرض الجاهزية بالافتراض.</p></header>

    <RetailUnifiedReadinessPanel owner={owner} closureId={closureId} />
    <RetailClosurePanel owner={owner} />
    {owner && closureId ? <RetailVisualControlPanel closureId={closureId} /> : null}
    {owner ? <RetailPartnerAccessPanel /> : null}

    <section className="grid gap-4 md:grid-cols-3">{(workspace.data ?? []).map((scope: any) => <Card key={scope.scope_id} title={scope.role_key}><p className="mt-2 text-sm leading-6 text-muted-foreground">فرع: {scope.branch_id ?? "مركزي"} · مخزن: {scope.warehouse_id ?? "غير محدد"} · صندوق: {scope.cash_drawer_ref ?? "غير محدد"}</p><p className="mt-2 text-xs text-muted-foreground">تنتهي الصلاحية: {scope.expires_at ? new Date(scope.expires_at).toLocaleString("ar-SA") : "غير محددة"}</p></Card>)}</section>

    {owner ? <section className="space-y-4"><Card title="قرارات المالك المعلقة" tone="owner"><p className="mt-2 text-sm leading-6 text-slate-200">هذه قائمة قرار فقط. لا تعرض شاشات أو أرصدة الموظفين، ولا تنفذ تحويلاً بنكياً.</p></Card><Card title="تعيين اختصاص موظف لمدة 90 يوماً"><p className="mt-2 text-sm leading-6 text-muted-foreground">التعيين لا يمنح إلا شاشة الدور المختار. غيّر الدور أو ألغِ النطاق عند تغيير الموقع أو الصندوق.</p><div className="mt-4 grid gap-3 md:grid-cols-2"><label className="text-sm font-bold">الموظف<select value={memberOpenId} onChange={event => setMemberOpenId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3"><option value="">اختر موظفاً</option>{(members.data ?? []).map((member: any) => <option key={member.user_open_id} value={member.user_open_id}>{member.name || "حساب بلا اسم"} · {member.tenant_role}</option>)}</select></label><label className="text-sm font-bold">الدور<select value={assignedRole} onChange={event => setAssignedRole(event.target.value as OperationalRole)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3">{Object.entries(operationalRoles).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>{assignedRole !== "CENTRAL_ACCOUNTANT" ? <label className="text-sm font-bold">رقم الفرع<input value={assignedBranch} onChange={event => setAssignedBranch(event.target.value)} type="number" min="1" className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" /></label> : null}{assignedRole === "CASHIER_BUYER" ? <label className="text-sm font-bold">مرجع الصندوق<input value={assignedDrawer} onChange={event => setAssignedDrawer(event.target.value)} maxLength={96} placeholder="مثال: POS-01" className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" /></label> : null}</div><button type="button" disabled={grantScope.isPending || !memberOpenId || (assignedRole !== "CENTRAL_ACCOUNTANT" && !assignedBranch) || (assignedRole === "CASHIER_BUYER" && !assignedDrawer.trim())} onClick={() => void assignOperationalRole()} className="mt-4 min-h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50">تعيين الاختصاص</button>{grantScope.error ? <p className="mt-3 text-sm text-red-700">لم يكتمل التعيين. تأكد من أن الحساب عضو نشط في المؤسسة وأن الفرع والصندوق موجودان.</p> : null}</Card>{ownerQueue.isLoading ? <p className="text-sm text-muted-foreground">جارٍ تحميل القرارات…</p> : (ownerQueue.data ?? []).length === 0 ? <Card title="لا توجد قرارات معلقة"><p className="mt-2 text-sm text-muted-foreground">لا توجد طلبات شراء أو دفع أو ربط مصدر بانتظار اعتمادك.</p></Card> : <div className="space-y-3">{ownerQueue.data?.map((item: any) => <Card key={item.authorization_id} title={`${item.authorization_type} · ${item.subject_ref}`}><p className="mt-2 text-sm">المبلغ المطلوب: {item.requested_amount ?? "—"} ر.س</p><p className="mt-1 text-sm text-muted-foreground">{item.reason}</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => decide.mutate({ authorizationId: item.authorization_id, decision: "APPROVED", amountLimit: Number(item.requested_amount ?? 0) })} className="min-h-10 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white">اعتماد ضمن الحد</button><button type="button" onClick={() => decide.mutate({ authorizationId: item.authorization_id, decision: "REJECTED" })} className="min-h-10 rounded-lg border border-red-200 px-4 text-sm font-bold text-red-700">رفض</button></div></Card>)}</div>}</section> : null}

    {cashier ? <section className="grid gap-5 lg:grid-cols-[1fr_.9fr]"><Card title="طلب نقص أو شراء"><div className="mt-4 space-y-3"><label className="block text-sm font-bold">سبب الطلب<input value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" placeholder="نقص حرج أو إعادة طلب" /></label><label className="block text-sm font-bold">الصنف أو الوصف<input value={description} onChange={event => setDescription(event.target.value)} maxLength={500} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" placeholder="اسم الصنف أو الباركود" /></label><div className="grid grid-cols-2 gap-3"><label className="text-sm font-bold">الكمية<input value={quantity} onChange={event => setQuantity(event.target.value)} type="number" min="0.001" className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" /></label><label className="text-sm font-bold">تكلفة الوحدة<input value={cost} onChange={event => setCost(event.target.value)} type="number" min="0" className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" /></label></div><button type="button" disabled={createRequest.isPending || !reason.trim() || !description.trim()} onClick={() => void submitPurchase()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50"><ClipboardList className="h-4 w-4"/>إرسال للمالك</button>{createRequest.error ? <p className="text-sm text-red-700">لم يُنشأ طلب. تحقق من نطاق الفرع والصندوق وصلاحية الحساب.</p> : null}</div></Card><Card title="طلباتي"><p className="mt-2 text-sm text-muted-foreground">لن ترى هوية من اعتمد أو رفض؛ تظهر لك حالة الطلب فقط.</p><div className="mt-4 space-y-2">{(myRequests.data ?? []).map((request: any) => <div key={request.request_id} className="rounded-xl border border-border p-3"><p className="font-bold">{request.request_number}</p><p className="mt-1 text-xs text-muted-foreground">{request.status} · {request.requested_amount} ر.س</p></div>)}</div></Card></section> : null}

    {cashier ? <section className="space-y-4">
      <Card title="تسجيل استلام فعلي — جزئي أو كامل">
        <p className="mt-2 text-sm text-muted-foreground">اختر طلب شراء اعتمده المالك، ثم أدخل ما وصل فعلياً فقط. الكمية المتبقية وحد الاعتماد يعاد التحقق منهما في الخادم داخل معاملة PostgreSQL.</p>
        <label className="mt-4 block text-sm font-bold">طلب الشراء
          <select
            data-testid="receipt-request-select"
            value={receiptRequestId}
            onChange={event => {
              setReceiptRequestId(event.target.value);
              setReceiptQuantities({}); setReceiptCosts({}); setSupplierInvoiceRef(""); setReceiptIdempotencyKey(crypto.randomUUID());
            }}
            className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3"
          >
            <option value="">اختر طلباً معتمداً</option>
            {(myRequests.data ?? []).filter((request: any) => ["APPROVED", "PARTIALLY_RECEIVED"].includes(request.status)).map((request: any) =>
              <option key={request.request_id} value={request.request_id}>{request.request_number} · {request.status}</option>
            )}
          </select>
        </label>
        {receiptContext.isFetching ? <p className="mt-3 text-sm text-muted-foreground">جارٍ تحميل بنود الطلب…</p> : null}
        {receiptContext.data ? <div className="mt-4 space-y-4">
          <label className="block text-sm font-bold">مرجع فاتورة المورد
            <input data-testid="supplier-invoice-ref" value={supplierInvoiceRef} onChange={event => setSupplierInvoiceRef(event.target.value)} maxLength={128} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" placeholder="مثال: INV-2026-001" />
          </label>
          <div className="space-y-3">
            {(receiptContext.data.lines ?? []).map((line: any) => {
              const lineId = Number(line.line_id);
              const remaining = Number(line.remaining_quantity ?? 0);
              return <div key={lineId} className="rounded-xl border border-border p-3">
                <p className="font-bold">{line.description}</p>
                <p className="mt-1 text-xs text-muted-foreground">المطلوب {line.requested_quantity} · المستلم {line.received_quantity} · المتبقي {remaining}</p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="text-sm font-bold">الكمية المستلمة الآن
                    <input data-testid={`receipt-qty-${lineId}`} value={receiptQuantities[lineId] ?? ""} onChange={event => setReceiptQuantities(current => ({ ...current, [lineId]: event.target.value }))} type="number" min="0" max={remaining} step="0.001" disabled={remaining <= 0} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" />
                  </label>
                  <label className="text-sm font-bold">تكلفة الوحدة الفعلية
                    <input data-testid={`receipt-cost-${lineId}`} value={receiptCosts[lineId] ?? ""} onChange={event => setReceiptCosts(current => ({ ...current, [lineId]: event.target.value }))} type="number" min="0" step="0.01" placeholder={String(line.expected_unit_cost ?? 0)} disabled={remaining <= 0} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" />
                  </label>
                </div>
              </div>;
            })}
          </div>
          <button data-testid="record-receipt-button" type="button" disabled={recordReceipt.isPending || !supplierInvoiceRef.trim()} onClick={() => void submitReceipt()} className="min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white disabled:opacity-50">{recordReceipt.isPending ? "جارٍ تسجيل الاستلام…" : "حفظ الاستلام الفعلي"}</button>
          {recordReceipt.data ? <p data-testid="receipt-success" className="text-sm text-emerald-700">تم تسجيل {recordReceipt.data.receiptNumber}{recordReceipt.data.deduplicated ? " دون تكرار القيد" : ""}.</p> : null}
          {recordReceipt.error ? <p data-testid="receipt-error" className="text-sm text-red-700">لم يكتمل الاستلام. راجع الكمية المتبقية، حد الاعتماد، رقم الفاتورة وصلاحية الدور.</p> : null}
        </div> : null}
      </Card>
    </section> : null}

    {accountant ? <section className="grid gap-5 lg:grid-cols-[1fr_.9fr]"><Card title="مطابقة الاستلام والفاتورة"><p className="mt-2 text-sm text-muted-foreground">لا يمكن للمحاسب مطابقة استلامه الشخصي، ولا يؤدي الاعتماد إلى دفع خارجي.</p><div className="mt-4 space-y-2">{(receipts.data ?? []).map((receipt: any) => <div key={receipt.receipt_id} className="rounded-xl border border-border p-3"><p className="font-bold">{receipt.receipt_number} · {receipt.supplier_invoice_ref}</p><p className="mt-1 text-xs text-muted-foreground">{receipt.received_amount} ر.س</p><div className="mt-3 flex gap-2"><button type="button" onClick={() => match.mutate({ receiptId: receipt.receipt_id, decision: "MATCH" })} className="min-h-10 rounded-lg bg-emerald-600 px-3 text-sm font-bold text-white">مطابقة</button><button type="button" onClick={() => match.mutate({ receiptId: receipt.receipt_id, decision: "EXCEPTION" })} className="min-h-10 rounded-lg border border-amber-300 px-3 text-sm font-bold text-amber-800">استثناء</button></div></div>)}</div></Card><Card title="حدود المحاسب" tone="warning"><p className="mt-2 text-sm leading-6">المحاسب يرى طابور المطابقة والتسوية فقط. لا يرى قرار المالك أو بيانات لوحة التحكم الخاصة به، ولا يملك تنفيذ التحويل البنكي من HRB.</p></Card></section> : null}

    <section className="grid gap-4 md:grid-cols-3"><Card title="حماية الدور"><ShieldCheck className="mt-3 h-6 w-6 text-blue-600"/><p className="mt-2 text-sm text-muted-foreground">كل إجراء يتحقق من الفرع والمخزن والصندوق والمدة في الخادم.</p></Card><Card title="لا وصول متبادل"><LockKeyhole className="mt-3 h-6 w-6 text-blue-600"/><p className="mt-2 text-sm text-muted-foreground">الحالة تظهر لمرسل الطلب دون اسم المعتمد أو تفاصيل لوحة المالك.</p></Card><Card title="لا تحويل تلقائي"><WalletCards className="mt-3 h-6 w-6 text-blue-600"/><p className="mt-2 text-sm text-muted-foreground">أي طلب دفع يبقى قراراً داخلياً موثقاً، ولا يتصل بالبنك أو المورد.</p></Card></section>
  </main>;
}
