import { useState } from "react";
import HRBLayout from "@/components/HRBLayout";
import { trpc } from "@/lib/trpc";
import { Search, Truck } from "lucide-react";
import { Input } from "@/components/ui/input";

const statusLabels: Record<string, string> = { active: "نشطة", maintenance: "صيانة", inactive: "متوقفة" };
const typeLabels: Record<string, string> = { truck: "شاحنة", van: "فان", pickup: "بيك أب", heavy: "ثقيلة" };

export default function VehiclesPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = trpc.vehicles.list.useQuery({ page, limit: 20, search, status });

  return (
    <HRBLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">إدارة المركبات</h1>
          <p className="text-muted-foreground text-sm mt-1">{data?.total || 0} مركبة إجمالاً</p>
        </div>

        <div className="hrb-card p-4 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="بحث برقم اللوحة أو الماركة..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pr-9 bg-secondary border-border" />
          </div>
          <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-lg bg-secondary border border-border text-sm text-foreground">
            <option value="">كل الحالات</option>
            <option value="active">نشطة</option>
            <option value="maintenance">صيانة</option>
            <option value="inactive">متوقفة</option>
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {isLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="hrb-card p-5 animate-pulse">
                <div className="h-4 bg-secondary rounded w-3/4 mb-3" />
                <div className="h-3 bg-secondary rounded w-1/2" />
              </div>
            ))
          ) : (data?.data || []).map((v: any) => (
            <div key={v.id} className="hrb-card p-5 hover:border-primary/30 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 flex items-center justify-center">
                  <Truck size={20} className="text-blue-400" />
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium status-${v.status}`}>
                  {statusLabels[v.status] || v.status}
                </span>
              </div>
              <p className="font-bold text-foreground text-lg">{v.plateNumber}</p>
              <p className="text-sm text-muted-foreground">{v.brand} {v.model} — {v.year}</p>
              <p className="text-xs text-muted-foreground mt-1">{typeLabels[v.type] || v.type}</p>
              {v.driverName && (
                <div className="mt-3 pt-3 border-t border-border">
                  <p className="text-xs text-muted-foreground">السائق المرتبط</p>
                  <p className="text-sm text-foreground font-medium">{v.driverName}</p>
                  {v.driverPhone && <p className="text-xs text-muted-foreground">{v.driverPhone}</p>}
                </div>
              )}
              <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
                <span>المسافة: {Number(v.mileage || 0).toLocaleString()} كم</span>
                {v.lastMaintenanceDate && <span>آخر صيانة: {new Date(v.lastMaintenanceDate).toLocaleDateString('ar-SA')}</span>}
              </div>
            </div>
          ))}
        </div>

        {(!data?.data || data.data.length === 0) && !isLoading && (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground hrb-card">
            <Truck size={48} className="mb-3 opacity-20" />
            <p>لا توجد مركبات</p>
          </div>
        )}
      </div>
    </HRBLayout>
  );
}

