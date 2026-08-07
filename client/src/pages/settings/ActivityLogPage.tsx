import { useState } from "react";
import { LogIn, FileText, Package, Users, Settings, Trash2, Edit, Plus, Filter, Calendar, User, RefreshCw, AlertCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";

// Action type configuration
const typeConfig: Record<string, { icon: any; color: string; bg: string; label: string }> = {
  LOGIN: { icon: LogIn, color: "text-blue-600", bg: "bg-blue-100", label: "دخول" },
  CREATE: { icon: Plus, color: "text-green-600", bg: "bg-green-100", label: "إضافة" },
  UPDATE: { icon: Edit, color: "text-amber-600", bg: "bg-amber-100", label: "تعديل" },
  DELETE: { icon: Trash2, color: "text-red-600", bg: "bg-red-100", label: "حذف" },
  SETTINGS: { icon: Settings, color: "text-purple-600", bg: "bg-purple-100", label: "إعدادات" },
  MIGRATION_APPLIED: { icon: FileText, color: "text-indigo-600", bg: "bg-indigo-100", label: "ترحيل" },
};

function getTypeConfig(action: string) {
  const upper = action.toUpperCase();
  if (typeConfig[upper]) return typeConfig[upper];
  if (upper.includes("CREATE") || upper.includes("ADD") || upper.includes("INSERT")) return typeConfig.CREATE;
  if (upper.includes("UPDATE") || upper.includes("EDIT") || upper.includes("MODIFY")) return typeConfig.UPDATE;
  if (upper.includes("DELETE") || upper.includes("REMOVE")) return typeConfig.DELETE;
  if (upper.includes("LOGIN") || upper.includes("AUTH")) return typeConfig.LOGIN;
  return { icon: FileText, color: "text-gray-600", bg: "bg-gray-100", label: action };
}

export default function ActivityLogPage() {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");

  const { data, isLoading, isError, error, refetch } = trpc.auditLog.list.useQuery(
    { page, limit: 20, action: actionFilter || undefined },
    { retry: false }
  );

  const { data: stats } = trpc.auditLog.stats.useQuery(undefined, { retry: false });

  // Handle auth error gracefully
  if (isError) {
    const isAuthError = (error as any)?.data?.code === "UNAUTHORIZED" || (error as any)?.message?.includes("UNAUTHORIZED");
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold text-foreground mb-2">سجل النشاط</h1>
        <p className="text-muted-foreground mb-6">جميع العمليات المسجلة في النظام</p>
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <AlertCircle size={48} className="text-muted-foreground mb-4" />
          <p className="text-lg font-medium text-foreground mb-2">
            {isAuthError ? "يتطلب تسجيل الدخول" : "غير متاح حالياً"}
          </p>
          <p className="text-sm text-muted-foreground">
            {isAuthError
              ? "سجل الدخول للاطلاع على سجل النشاط الخاص بمؤسستك"
              : "تعذر الاتصال بقاعدة البيانات — حاول مرة أخرى لاحقاً"}
          </p>
        </div>
      </div>
    );
  }

  const activities = data?.data || [];
  const total = data?.total || 0;
  const totalPages = data?.totalPages || 1;

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">سجل النشاط</h1>
          <p className="text-muted-foreground text-sm">
            {stats ? `${stats.total} سجل إجمالي — ${stats.today} اليوم` : "جميع العمليات المسجلة"}
          </p>
        </div>
        <button
          onClick={() => refetch()}
          className="p-2 rounded-lg hover:bg-muted transition-colors"
          aria-label="تحديث"
        >
          <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />
        </button>
      </div>

      {/* Filters */}
      {stats && stats.distinctActions.length > 0 && (
        <div className="flex gap-2 mb-4 flex-wrap">
          <button
            onClick={() => setActionFilter("")}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              !actionFilter ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            الكل
          </button>
          {stats.distinctActions.slice(0, 8).map((action: string) => (
            <button
              key={action}
              onClick={() => setActionFilter(action)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                actionFilter === action ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {getTypeConfig(action).label}
            </button>
          ))}
        </div>
      )}

      {/* Activity List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="animate-pulse flex gap-3 p-4 rounded-xl bg-card border border-border">
              <div className="w-10 h-10 rounded-full bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="w-48 h-4 bg-muted rounded" />
                <div className="w-32 h-3 bg-muted rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : activities.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <FileText size={48} className="text-muted-foreground mb-4" />
          <p className="text-lg font-medium text-foreground mb-2">لا توجد سجلات نشاط</p>
          <p className="text-sm text-muted-foreground">
            ستظهر العمليات هنا تلقائياً عند استخدام النظام
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {activities.map((entry) => {
            const config = getTypeConfig(entry.action);
            const Icon = config.icon;
            const date = new Date(entry.createdAt);
            const timeStr = date.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" });
            const dateStr = date.toLocaleDateString("ar-SA", { day: "numeric", month: "short" });

            return (
              <div key={entry.id} className="flex items-center gap-3 p-4 rounded-xl bg-card border border-border hover:border-primary/20 transition-colors">
                <div className={`w-10 h-10 rounded-full ${config.bg} flex items-center justify-center shrink-0`}>
                  <Icon size={16} className={config.color} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground text-sm truncate">{entry.action}</span>
                    {entry.entityType && (
                      <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded">
                        {entry.entityType}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    {entry.actorId && (
                      <span className="text-xs text-muted-foreground">{entry.actorId}</span>
                    )}
                    {entry.entityId && (
                      <span className="text-xs text-muted-foreground">← {entry.entityId}</span>
                    )}
                  </div>
                </div>
                <div className="text-left shrink-0">
                  <div className="text-xs text-muted-foreground">{timeStr}</div>
                  <div className="text-xs text-muted-foreground">{dateStr}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="px-3 py-1.5 rounded-lg bg-muted text-sm disabled:opacity-50"
          >
            السابق
          </button>
          <span className="text-sm text-muted-foreground">
            صفحة {page} من {totalPages}
          </span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="px-3 py-1.5 rounded-lg bg-muted text-sm disabled:opacity-50"
          >
            التالي
          </button>
        </div>
      )}

      {/* Total count */}
      {total > 0 && (
        <p className="text-center text-xs text-muted-foreground mt-4">
          إجمالي السجلات: {total}
        </p>
      )}
    </div>
  );
}
