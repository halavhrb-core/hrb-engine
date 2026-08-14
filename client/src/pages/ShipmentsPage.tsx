import { useState } from "react";
import HRBLayout from "@/components/HRBLayout";
import { trpc } from "@/lib/trpc";
import { Search, Filter, Package } from "lucide-react";
import { Input } from "@/components/ui/input";

/**
 * The ten-state custody cycle as deployed. Declared here rather than cast at the call
 * site: a cast would let an invalid state reach the router and fail at runtime, whereas
 * a typed state fails while the filter control is being written.
 */
type ShipmentStatus =
  | "draft"
  | "pending"
  | "pending_approval"
  | "approved"
  | "assigned"
  | "in_transit"
  | "delivered"
  | "pod_confirmed"
  | "invoiced"
  | "closed"
  | "cancelled";


const statusLabels: Record<string, string> = {
  in_transit: "قيد التنفيذ", delivered: "مكتمل", pending: "معلق", cancelled: "ملغى"
};

export default function ShipmentsPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ShipmentStatus | "">("");
  const [page, setPage] = useState(1);

  const { data, isLoading } = trpc.shipments.list.useQuery({
    page,
    limit: 20,
    search,
    // The router takes the ten-state custody enum. Narrowing here keeps that enum
    // closed rather than widening it to string for the sake of a filter control.
    status: status || undefined,
  });

  return (
    <HRBLayout>
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">إدارة الشحنات</h1>
            <p className="text-muted-foreground text-sm mt-1">{data?.total || 0} شحنة إجمالاً</p>
          </div>
        </div>

        {/* Filters */}
        <div className="hrb-card p-4 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="بحث برقم التتبع أو العميل..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pr-9 bg-secondary border-border" />
          </div>
          <select value={status} onChange={e => { setStatus(e.target.value as ShipmentStatus | ""); setPage(1); }}
            className="px-3 py-2 rounded-lg bg-secondary border border-border text-sm text-foreground">
            <option value="">كل الحالات</option>
            <option value="pending">معلق</option>
            <option value="in_transit">قيد التنفيذ</option>
            <option value="delivered">مكتمل</option>
            <option value="cancelled">ملغى</option>
          </select>
        </div>

        {/* Table */}
        <div className="hrb-card overflow-hidden">
          {isLoading ? (
            <div className="flex items-center justify-center h-48">
              <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-secondary/30">
                  <tr>
                    {["رقم التتبع","العميل","المصدر","الوجهة","الوزن","القيمة","السائق","الحالة","التاريخ"].map(h => (
                      <th key={h} className="text-right py-3 px-4 text-muted-foreground font-medium whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data?.data || []).map((s: any) => (
                    <tr key={s.id} className="border-b border-border/50 hover:bg-secondary/20 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-primary">{s.trackingNumber}</td>
                      <td className="py-3 px-4 text-foreground">{s.customerName || '—'}</td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{s.origin}</td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{s.destination}</td>
                      <td className="py-3 px-4 text-foreground">{s.weight} كغ</td>
                      <td className="py-3 px-4 text-foreground">{Number(s.value).toLocaleString()} ر.س</td>
                      <td className="py-3 px-4 text-muted-foreground">{s.driverName || '—'}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium status-${s.status}`}>
                          {statusLabels[s.status] || s.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{new Date(s.createdAt).toLocaleDateString('ar-SA')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(!data?.data || data.data.length === 0) && (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Package size={40} className="mb-3 opacity-30" />
                  <p>لا توجد شحنات</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pagination */}
        {data && data.total > 20 && (
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">صفحة {page} من {Math.ceil(data.total / 20)}</p>
            <div className="flex gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="px-3 py-1.5 rounded-lg bg-secondary text-sm disabled:opacity-40">السابق</button>
              <button onClick={() => setPage(p => p + 1)} disabled={page * 20 >= data.total} className="px-3 py-1.5 rounded-lg bg-secondary text-sm disabled:opacity-40">التالي</button>
            </div>
          </div>
        )}
      </div>
    </HRBLayout>
  );
}

