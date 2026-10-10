/**
 * LinkedTransactions — سجل حركات قطع الغيار المعزول للمؤسسة
 * يعرض حركات المخزون المثبتة فقط؛ لا يدّعي وجود قيد محاسبي تلقائي
 */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { ArrowLeftRight, Calendar, Filter, RefreshCw, Loader2, Package, BookOpen } from "lucide-react";
import { HRBSectorShell, HRBLoadingState, HRBEmptyState } from "@/components/HRBSectorShell";

export default function LinkedTransactions() {
  const [dateFilter, setDateFilter] = useState("");
  const { data, isLoading, isError, refetch, isFetching } = trpc.inventory.listSparePartMovements.useQuery(
    { limit: 50, offset: 0 },
    { refetchInterval: 30000 }
  );

  const movements = (data?.movements ?? []) as any[];
  const filtered = dateFilter
    ? movements.filter((m: any) => { const value = Number(m.createdAt); return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === dateFilter; })
    : movements;

  return (
    <HRBSectorShell
      title="حركات قطع الغيار"
      subtitle="سجل المخزون التشغيلي"
      backHref="/sectors/logistics"
      backLabel="اللوجستيات"
      headerActions={
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="p-2 rounded-xl transition-all active:scale-95"
          style={{ background: "oklch(0.42 0.22 264 / 0.2)", color: "oklch(0.55 0.20 264)" }}
          aria-label="تحديث"
        >
          <RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
        </button>
      }
    >
      {/* Filter Bar */}
      <div className="px-4 pt-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm"
            style={{ background: "oklch(0.13 0.03 255)", border: "1px solid oklch(0.22 0.04 255)" }}>
            <Calendar className="w-4 h-4" style={{ color: "oklch(0.65 0.15 75)" }} />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="bg-transparent border-none outline-none text-white text-sm"
              style={{ colorScheme: "dark" }}
            />
            {dateFilter && (
              <button onClick={() => setDateFilter("")} className="text-xs text-red-400 hover:text-red-300">
                مسح
              </button>
            )}
          </div>
          <div className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>
            {filtered.length} حركة مرتبطة
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="px-4 py-4 space-y-3">
        {isLoading && <HRBLoadingState message="جاري تحميل الحركات..." />}
        {isError && (
          <HRBEmptyState
            icon="⚠️"
            title="خطأ في تحميل البيانات"
            description="تعذر الاتصال بالخادم"
            action={
              <button onClick={() => refetch()} className="px-4 py-2 rounded-xl text-sm font-bold text-white"
                style={{ background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" }}>
                إعادة المحاولة
              </button>
            }
          />
        )}
        {!isLoading && !isError && filtered.length === 0 && (
          <HRBEmptyState
            icon="🔗"
            title="لا توجد حركات مرتبطة"
            description="ستظهر هنا حركات قطع الغيار المثبتة في مخزون المؤسسة الحالية"
          />
        )}
        {filtered.map((m: any) => (
          <div
            key={m.id}
            className="rounded-2xl border p-4 transition-all hover:border-opacity-60"
            style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}
          >
            <div className="flex items-start gap-3">
              {/* Icon */}
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: "oklch(0.42 0.22 264 / 0.2)" }}>
                <ArrowLeftRight className="w-5 h-5" style={{ color: "oklch(0.55 0.20 264)" }} />
              </div>
              {/* Details */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white truncate">
                    {m.notes || "حركة مخزون"}
                  </p>
                  <span className="text-xs shrink-0 px-2 py-0.5 rounded-full"
                    style={{ background: "oklch(0.55 0.18 145 / 0.15)", color: "oklch(0.55 0.18 145)" }}>
                    {m.movementType === "sale" ? "صرف" : m.movementType === "purchase" ? "شراء" : m.movementType}
                  </span>
                </div>
                <div className="flex items-center gap-4 mt-2 text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>
                  <span className="flex items-center gap-1">
                    <Package className="w-3 h-3" />
                    الكمية: {m.quantity}
                  </span>
                  <span className="flex items-center gap-1">
                    <BookOpen className="w-3 h-3" />
                    {Number(m.unitCost || 0) * Number(m.quantity || 0)} ر.س
                  </span>
                  {m.referenceNumber && (
                    <span className="font-mono">{m.referenceNumber}</span>
                  )}
                </div>
                <p className="text-xs mt-1" style={{ color: "oklch(0.50 0.01 240)" }}>
                  {m.createdAt ? new Date(m.createdAt).toLocaleString("ar-SA") : "—"}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </HRBSectorShell>
  );
}