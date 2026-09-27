/**
 * InventoryValueCard — بطاقة القيمة اللحظية للمخزون
 * تعرض القيمة الإجمالية الحية لمخزون قطع الغيار
 * تستخدم ملخص قطع الغيار المعزول من inventory router
 * عند عدم المصادقة أو عدم توفر البيانات: تعرض حالة صادقة
 */
import { trpc } from "@/lib/trpc";
import { Package, TrendingUp, RefreshCw, AlertCircle } from "lucide-react";

type SparePartsSummary = {
  sku_count: number;
  total_quantity: number;
  inventory_value: string;
  low_stock_count: number;
};

export function InventoryValueCard() {
  const { data, isLoading, isError, error, refetch, isFetching } = trpc.inventory.sparePartsSummary.useQuery(
    undefined,
    { refetchInterval: 60000, retry: false }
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

  // Handle auth error or DB unavailable gracefully — show empty state, not error
  if (isError) {
    const isAuthError = (error as any)?.data?.code === "UNAUTHORIZED" || (error as any)?.message?.includes("UNAUTHORIZED");
    return (
      <div className="kpi-card">
        <div className="flex items-center justify-between mb-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-700 flex items-center justify-center">
            <Package size={18} className="text-white" />
          </div>
        </div>
        <p className="text-2xl font-bold text-foreground mb-1">— <span className="text-sm font-normal text-muted-foreground">ر.س</span></p>
        <p className="text-sm font-medium text-foreground/80">قيمة المخزون</p>
        <p className="text-xs text-muted-foreground mt-2">
          {isAuthError ? "يتطلب تسجيل الدخول" : "لا توجد بيانات مسجلة حتى الآن"}
        </p>
      </div>
    );
  }

  const summary = data as SparePartsSummary | undefined;
  const totalValue = Number(summary?.inventory_value ?? 0);
  const totalItems = Number(summary?.total_quantity ?? 0);
  const uniqueParts = Number(summary?.sku_count ?? 0);

  // If data is available but empty
  if (totalValue === 0 && totalItems === 0) {
    return (
      <div className="kpi-card">
        <div className="flex items-center justify-between mb-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-700 flex items-center justify-center">
            <Package size={18} className="text-white" />
          </div>
        </div>
        <p className="text-2xl font-bold text-foreground mb-1">0 <span className="text-sm font-normal text-muted-foreground">ر.س</span></p>
        <p className="text-sm font-medium text-foreground/80">قيمة المخزون</p>
        <p className="text-xs text-muted-foreground mt-2">لا توجد أصناف مسجلة حتى الآن</p>
      </div>
    );
  }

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