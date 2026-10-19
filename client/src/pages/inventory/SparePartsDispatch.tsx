/**
 * SparePartsDispatch — صرف قطع الغيار مع القيد المحاسبي التلقائي
 * ميزة جديدة: واجهة صرف قطع الغيار مع تأثيرات حالة حقيقية
 * عند الصرف: يخصم المخزون + ينشئ قيد محاسبي تلقائياً
 */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Wrench, Package, BookOpen, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { HRBSectorShell, HRBEmptyState } from "@/components/HRBSectorShell";
import { OperationFeedback, useOperationStatus } from "@/components/OperationFeedback";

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

  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [form, setForm] = useState({
    partId: 0,
    quantity: 1,
    reason: "MAINTENANCE" as "MAINTENANCE" | "DISPATCH" | "SALE" | "DAMAGE",
    notes: "",
  });

  const changeForm = (next: typeof form) => {
    setForm(next);
    setIdempotencyKey(crypto.randomUUID());
  };

  const parts = trpc.spareParts.list.useQuery({ page: 1, limit: 200, search: "" });
  const dispatch = trpc.logisticsAccounting.processPartsTransaction.useMutation({
    onMutate: () => {
      opStatus.startOperation("جاري صرف القطعة وإنشاء القيد المحاسبي...");
    },
    onSuccess: (result: any) => {
      opStatus.completeOperation(
        `تم الصرف: ${result.inventoryUpdate.deductedQuantity} وحدة — القيد ${result.journalEntry.reference} (${result.journalEntry.amount} ر.س)`
      );
      utils.logisticsAccounting.getInventoryValue.invalidate();
      utils.logisticsAccounting.getLinkedTransactions.invalidate();
      utils.spareParts.list.invalidate();
      setForm({ partId: 0, quantity: 1, reason: "MAINTENANCE", notes: "" });
      setIdempotencyKey(crypto.randomUUID());
    },
    onError: (err: any) => {
      opStatus.failOperation(err.message || "فشل في صرف القطعة");
    },
  });

  const partsList = (parts.data as any)?.data ?? [];
  const selectedPart = partsList.find((p: any) => p.id === form.partId);

  return (
    <HRBSectorShell
      title="صرف قطع الغيار"
      subtitle="خصم مخزون + قيد محاسبي تلقائي"
      backHref="/sectors/inventory"
      backLabel="المخزون"
    >
      <div className="px-4 py-6 max-w-lg mx-auto space-y-6">
        {/* Part Selection */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-white">القطعة</label>
          <select
            value={form.partId}
            onChange={(e) => changeForm({ ...form, partId: Number(e.target.value) })}
            className="w-full rounded-xl px-4 py-3 text-sm outline-none"
            style={INPUT_STYLE}
          >
            <option value={0}>اختر قطعة الغيار...</option>
            {partsList.map((p: any) => (
              <option key={p.id} value={p.id}>
                {p.name} — المتاح: {p.quantity} (رقم: {p.partNumber})
              </option>
            ))}
          </select>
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
                  <span>سعر الوحدة: <strong className="text-white">{Number(selectedPart.costPrice || selectedPart.unitPrice || 0).toLocaleString()} ر.س</strong></span>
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
            max={selectedPart?.quantity || 999}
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
            value={form.notes}
            onChange={(e) => changeForm({ ...form, notes: e.target.value })}
            className="w-full rounded-xl px-4 py-3 text-sm outline-none resize-none h-20"
            style={INPUT_STYLE}
            placeholder="مثال: صيانة شاحنة رقم 5..."
          />
        </div>

        {/* Preview */}
        {selectedPart && form.quantity > 0 && (
          <div className="rounded-2xl border p-4 space-y-2" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.65 0.15 75 / 0.3)" }}>
            <p className="text-xs font-medium" style={{ color: "oklch(0.65 0.15 75)" }}>معاينة القيد المحاسبي التلقائي</p>
            <div className="flex justify-between text-sm">
              <span style={{ color: "oklch(0.60 0.01 240)" }}>مدين: {form.reason === "MAINTENANCE" ? "تكلفة الصيانة" : form.reason === "SALE" ? "تكلفة البضاعة" : "مصاريف لوجستية"}</span>
              <span className="text-white font-semibold">{(form.quantity * Number(selectedPart.costPrice || selectedPart.unitPrice || 0)).toLocaleString()} ر.س</span>
            </div>
            <div className="flex justify-between text-sm">
              <span style={{ color: "oklch(0.60 0.01 240)" }}>دائن: مخزون قطع الغيار</span>
              <span className="text-white font-semibold">{(form.quantity * Number(selectedPart.costPrice || selectedPart.unitPrice || 0)).toLocaleString()} ر.س</span>
            </div>
          </div>
        )}

        {/* Submit */}
        <button
          onClick={() => dispatch.mutate({
            partId: form.partId,
            quantity: form.quantity,
            reason: form.reason,
            idempotencyKey,
            notes: form.notes || undefined,
          })}
          disabled={!form.partId || form.quantity < 1 || dispatch.isPending}
          className="w-full py-3 rounded-xl text-sm font-bold text-white disabled:opacity-40 transition-all active:scale-[0.98]"
          style={BTN_PRIMARY}
        >
          {dispatch.isPending ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              جاري الصرف...
            </span>
          ) : (
            "صرف القطعة وإنشاء القيد"
          )}
        </button>
      </div>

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
