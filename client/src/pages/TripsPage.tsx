import { useState } from "react";
import HRBLayout from "@/components/HRBLayout";
import { trpc } from "@/lib/trpc";
import { MapPin } from "lucide-react";

const statusLabels: Record<string, string> = { active: "جارية", completed: "مكتملة", planned: "مخططة", cancelled: "ملغاة" };

export default function TripsPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = trpc.trips.list.useQuery({ page, limit: 20 });

  return (
    <HRBLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">سجل الرحلات</h1>
          <p className="text-muted-foreground text-sm mt-1">{data?.total || 0} رحلة إجمالاً</p>
        </div>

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
                    {["المركبة","السائق","المصدر","الوجهة","المسافة","تكلفة الوقود","الحالة","تاريخ البدء"].map(h => (
                      <th key={h} className="text-right py-3 px-4 text-muted-foreground font-medium whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data?.data || []).map((t: any) => (
                    <tr key={t.id} className="border-b border-border/50 hover:bg-secondary/20 transition-colors">
                      <td className="py-3 px-4 font-medium text-foreground">{t.plateNumber || '—'}</td>
                      <td className="py-3 px-4 text-muted-foreground">{t.driverName || '—'}</td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{t.origin}</td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{t.destination}</td>
                      <td className="py-3 px-4 text-foreground">{t.distanceKm} كم</td>
                      <td className="py-3 px-4 text-foreground">{Number(t.fuelCost).toLocaleString()} ر.س</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium status-${t.status}`}>
                          {statusLabels[t.status] || t.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{t.startedAt ? new Date(t.startedAt).toLocaleDateString('ar-SA') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(!data?.data || data.data.length === 0) && (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <MapPin size={40} className="mb-3 opacity-30" />
                  <p>لا توجد رحلات</p>
                </div>
              )}
            </div>
          )}
        </div>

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

