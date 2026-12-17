import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Wrench, Loader2 } from "lucide-react";
import { HRBSectorShell } from "@/components/HRBSectorShell";
import { OperationFeedback, useOperationStatus } from "@/components/OperationFeedback";

import { dispatchPreview, type DispatchPart } from "./dispatchPreview";

const PAGE_SIZE = 100;
const amount = (halalas: number) => (halalas / 100).toLocaleString("ar-SA", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const REASONS = [
  { value: "MAINTENANCE", label: "صيانة", icon: "🔧" },
  { value: "DISPATCH", label: "صرف تشغيلي", icon: "🚛" },
  { value: "SALE", label: "بيع", icon: "💰" },
  { value: "DAMAGE", label: "تالف", icon: "⚠️" },
] as const;

const BTN_PRIMARY = { background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" };
const INPUT_STYLE = { background: "oklch(0.18 0.03 255)", border: "1px solid oklch(0.22 0.04 255)", color: "white" };

export default function SparePartsDispatch() {
  const utils = trpc.useUtils();
  const opStatus = useOperationStatus();

  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [form, setForm] = useState({
    partId: 0,
    quantity: 1,
    reason: "MAINTENANCE" as "MAINTENANCE" | "DISPATCH" | "SALE" | "DAMAGE",
    notes: "",
  });

  const changeForm = (next: typeof form) => {
    if (next.partId === form.partId && next.quantity === form.quantity &&
        next.reason === form.reason && next.notes === form.notes) return;
    setForm(next);
    setIdempotencyKey(crypto.randomUUID());
  };

  const parts = trpc.inventory.listSpareParts.useQuery({
    search, lowStock: false, limit: PAGE_SIZE + 1, offset,
  });
  const dispatch = trpc.logisticsAccounting.processPartsTransaction.useMutation({
    onMutate: () => {
      opStatus.startOperation("جارٍ صرف القطعة وإنشاء مسودة القيد…");
    },
    onSuccess: (result) => {
      const message = result.deduplicated ? "استُعيدت العملية دون تكرار الخصم" : "تم الصرف وإنشاء مسودة قيد";
      opStatus.completeOperation(
        `${message} — ${result.journalEntry.reference} (${Number(result.journalEntry.amount).toFixed(2)} ر.س)`
      );
      void utils.logisticsAccounting.getInventoryValue.invalidate();
      void utils.logisticsAccounting.getLinkedTransactions.invalidate();
      void utils.inventory.listSpareParts.invalidate();
      void utils.inventory.sparePartsSummary.invalidate();
      void utils.inventory.listSparePartMovements.invalidate();
      void utils.accounting.getJournalEntries.invalidate();
      setForm({ partId: 0, quantity: 1, reason: "MAINTENANCE", notes: "" });
      setIdempotencyKey(crypto.randomUUID());
    },
    onError: (err) => {
      opStatus.failOperation(err.message || "فشل في صرف القطعة");
    },
  });

  const rows = (parts.data ?? []) as DispatchPart[];
  const partsList = rows.slice(0, PAGE_SIZE);
  const selectedPart = partsList.find(p => p.id === form.partId);
  const preview = dispatchPreview(selectedPart, form.quantity);
  const canSubmit = Boolean(preview) && parts.isSuccess && !parts.isFetching && !dispatch.isPending;

  function selectPage(nextOffset: number) {
    setOffset(nextOffset);
    changeForm({ ...form, partId: 0 });
  }

  return (
    <HRBSectorShell
      title="صرف قطع الغيار"
      subtitle="خصم من المخزون وإنشاء مسودة قيد للمراجعة"
      backHref="/inventory/spare-parts"
      backLabel="قطع الغيار"
    >
      <fieldset disabled={dispatch.isPending} className="px-4 py-6 max-w-lg mx-auto space-y-6">
        <div className="space-y-2">
          <label htmlFor="part-search" className="text-sm font-medium">ابحث بالاسم أو رقم القطعة</label>
          <input id="part-search" type="search" maxLength={120} value={search}
            onChange={e => { setSearch(e.target.value); selectPage(0); }}
            className="w-full rounded-xl px-4 py-3 text-sm" style={INPUT_STYLE} />
          {parts.isError ? (
            <div role="alert" className="text-sm">
              تعذّر تحميل القطع.
              <button type="button" className="mx-2 underline" onClick={() => parts.refetch()}>إعادة المحاولة</button>
            </div>
          ) : parts.isFetching ? <p role="status">جارٍ التحميل…</p>
            : partsList.length === 0 && <p role="status">لا توجد قطع مطابقة في هذه الصفحة.</p>}
          <label htmlFor="dispatch-part" className="text-sm font-medium text-white">القطعة</label>
          <select
            id="dispatch-part" disabled={parts.isFetching || !parts.isSuccess}
            value={form.partId}
            onChange={(e) => changeForm({ ...form, partId: Number(e.target.value) })}
            className="w-full rounded-xl px-4 py-3 text-sm outline-none"
            style={INPUT_STYLE}
          >
            <option value={0}>اختر قطعة الغيار...</option>
            {partsList.map(p => (
              <option key={p.id} value={p.id}>
                {p.name} — المتاح: {p.quantity} (رقم: {p.sku})
              </option>
            ))}
          </select>
          {(offset > 0 || rows.length > PAGE_SIZE) && (
            <div className="flex items-center justify-between text-sm">
              <button type="button" disabled={!offset || parts.isFetching} onClick={() => selectPage(offset - PAGE_SIZE)}>السابق</button>
              <span>صفحة {1 + offset / PAGE_SIZE}</span>
              <button type="button" disabled={rows.length <= PAGE_SIZE || parts.isFetching || offset >= 1_000_000}
                onClick={() => selectPage(offset + PAGE_SIZE)}>التالي</button>
            </div>
          )}
        </div>

        {/* Selected Part Info */}
        {selectedPart && (
          <div className="rounded-2xl border p-4" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.42 0.22 264 / 0.3)" }}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "oklch(0.42 0.22 264 / 0.2)" }}>
                <Wrench className="w-5 h-5" style={{ color: "oklch(0.55 0.20 264)" }} />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-white">{selectedPart.name}</p>
                <div className="flex gap-4 mt-1 text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>
                  <span>المتاح: <strong className="text-white">{selectedPart.quantity}</strong></span>
                  <span>تكلفة الوحدة <strong className="text-white">{preview ? amount(preview.unitHalalas) + " ر.س" : "—"}</strong></span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Quantity */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-white">الكمية</label>
          <input
            type="number"
            min={1}
            aria-label="الكمية" step={1} max={Math.min(Number(selectedPart?.quantity ?? 0), 1_000_000)}
            value={form.quantity}
            onChange={(e) => changeForm({ ...form, quantity: Number(e.target.value) })}
            className="w-full rounded-xl px-4 py-3 text-sm outline-none"
            style={INPUT_STYLE}
          />
        </div>

        {/* Reason */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-white">سبب الصرف</label>
          <div className="grid grid-cols-2 gap-2">
            {REASONS.map((r) => (
              <button
                key={r.value}
                onClick={() => changeForm({ ...form, reason: r.value })}
                className="rounded-xl px-3 py-3 text-sm font-medium transition-all text-center"
                style={{
                  background: form.reason === r.value ? "oklch(0.42 0.22 264 / 0.3)" : "oklch(0.13 0.03 255)",
                  border: `1px solid ${form.reason === r.value ? "oklch(0.55 0.20 264)" : "oklch(0.22 0.04 255)"}`,
                  color: form.reason === r.value ? "white" : "oklch(0.60 0.01 240)",
                }}
              >
                <span className="text-lg">{r.icon}</span>
                <span className="block mt-1">{r.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Notes */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-white">ملاحظات (اختياري)</label>
          <textarea
            aria-label="ملاحظات" maxLength={1000}
            value={form.notes}
            onChange={(e) => changeForm({ ...form, notes: e.target.value })}
            className="w-full rounded-xl px-4 py-3 text-sm outline-none resize-none h-20"
            style={INPUT_STYLE}
            placeholder="مثال: صيانة شاحنة رقم 5..."
          />
        </div>

        {/* Preview */}
        {selectedPart && !preview && <p role="alert">تحقق من تكلفة القطعة وأدخل كمية صحيحة ضمن الرصيد المتاح.</p>}
        {preview && (
          <div className="rounded-2xl border p-4 space-y-2" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.65 0.15 75 / 0.3)" }}>
            <p className="text-xs font-medium" style={{ color: "oklch(0.65 0.15 75)" }}>معاينة مسودة القيد حسب التكلفة الحالية</p>
            <div className="flex justify-between text-sm">
              <span style={{ color: "oklch(0.60 0.01 240)" }}>مدين: {form.reason === "MAINTENANCE" ? "تكلفة الصيانة" : form.reason === "SALE" ? "تكلفة البضاعة" : "مصاريف لوجستية"}</span>
              <span className="text-white font-semibold">{amount(preview.totalHalalas)} ر.س</span>
            </div>
            <div className="flex justify-between text-sm">
              <span style={{ color: "oklch(0.60 0.01 240)" }}>دائن: مخزون قطع الغيار</span>
              <span className="text-white font-semibold">{amount(preview.totalHalalas)} ر.س</span>
            </div>
          </div>
        )}

        {/* Submit */}
        <button
          onClick={() => canSubmit && dispatch.mutate({
            partId: form.partId,
            quantity: form.quantity,
            reason: form.reason,
            idempotencyKey,
            notes: form.notes || undefined,
          })}
          disabled={!canSubmit}
          className="w-full py-3 rounded-xl text-sm font-bold text-white disabled:opacity-40 transition-all active:scale-[0.98]"
          style={BTN_PRIMARY}
        >
          {dispatch.isPending ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              جاري الصرف...
            </span>
          ) : (
            "صرف القطعة وإنشاء مسودة قيد"
          )}
        </button>
      </fieldset>

      {/* Real Operation Feedback */}
      <OperationFeedback
        status={opStatus.status}
        loadingMessage={opStatus.message.loading}
        successMessage={opStatus.message.success}
        errorMessage={opStatus.message.error}
        onDismiss={opStatus.reset}
      />
    </HRBSectorShell>
  );
}
