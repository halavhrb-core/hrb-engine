/**
 * InventoryValueCard — بطاقة القيمة اللحظية للمخزون
 * ميزة جديدة: تعرض القيمة الإجمالية الحية لمخزون قطع الغيار
 * تستخدم دالة getInventoryValue من logisticsAccounting router
 */
import { trpc } from "@/lib/trpc";
import { Package, TrendingUp, RefreshCw, AlertCircle } from "lucide-react";

export function InventoryValueCard() {
  const { data, isLoading, isError, refetch, isFetching } = trpc.logisticsAccounting.getInventoryValue.useQuery(
    undefined,
    { refetchInterval: 60000 }
  );

  if (isLoading) {
    return (
      <div className="kpi-card animate-pulse">
        <div className="flex items-center justify-between mb-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-700 flex items-center justify-center">
            <Package size={18} className="text-white" />
          </div>
          <div className="w-16 h-4 bg-muted rounded" />
        </div>
        <div className="w-24 h-7 bg-muted rounded mb-1" />
        <div className="w-32 h-4 bg-muted rounded" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="kpi-card">
        <div className="flex items-center justify-between mb-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-red-700 flex items-center justify-center">
            <AlertCircle size={18} className="text-white" />
          </div>
          <button onClick={() => refetch()} className="text-xs text-muted-foreground hover:text-foreground">
            <RefreshCw size={14} />
          </button>
        </div>
        <p className="text-sm text-destructive font-medium">خطأ في التحميل</p>
        <p className="text-xs text-muted-foreground">اضغط لإعادة المحاولة</p>
      </div>
    );
  }

  const totalValue = Number(data?.totalValue ?? 0);
  const totalItems = Number(data?.totalItems ?? 0);
  const uniqueParts = Number(data?.uniqueParts ?? 0);

  return (
    <div className="kpi-card group cursor-default">
      <div className="flex items-start justify-between mb-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-700 flex items-center justify-center shrink-0">
          <Package size={18} className="text-white" />
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded-lg hover:bg-muted"
          aria-label="تحديث القيمة"
        >
          <RefreshCw size={12} className={`text-muted-foreground ${isFetching ? "animate-spin" : ""}`} />
        </button>
      </div>
      <p className="text-2xl font-bold text-foreground mb-1">
        {totalValue.toLocaleString("ar-SA")} <span className="text-sm font-normal text-muted-foreground">ر.س</span>
      </p>
      <p className="text-sm font-medium text-foreground/80">قيمة المخزون اللحظية</p>
      <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
        <span>{totalItems.toLocaleString()} وحدة</span>
        <span className="w-1 h-1 rounded-full bg-muted-foreground" />
        <span>{uniqueParts} صنف</span>
      </div>
    </div>
  );
}
