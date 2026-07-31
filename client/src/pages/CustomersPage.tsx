import { useState } from "react";
import HRBLayout from "@/components/HRBLayout";
import { trpc } from "@/lib/trpc";
import { Search, Users, Phone, MapPin, Package } from "lucide-react";
import { Input } from "@/components/ui/input";

export default function CustomersPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = trpc.customers.list.useQuery({ page, limit: 20, search });

  return (
    <HRBLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">إدارة العملاء</h1>
          <p className="text-muted-foreground text-sm mt-1">{data?.total || 0} عميل إجمالاً</p>
        </div>

        <div className="hrb-card p-4">
          <div className="relative">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="بحث بالاسم أو الهاتف أو المدينة..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pr-9 bg-secondary border-border" />
          </div>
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
                    {["العميل","الهاتف","المدينة","نوع العمل","الطلبات","إجمالي الإنفاق","تاريخ الانضمام"].map(h => (
                      <th key={h} className="text-right py-3 px-4 text-muted-foreground font-medium whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data?.data || []).map((c: any) => (
                    <tr key={c.id} className="border-b border-border/50 hover:bg-secondary/20 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-purple-500/20 flex items-center justify-center text-purple-400 font-bold text-xs shrink-0">
                            {c.name?.charAt(0) || '?'}
                          </div>
                          <span className="font-medium text-foreground">{c.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">{c.phone}</td>
                      <td className="py-3 px-4 text-muted-foreground">{c.city}</td>
                      <td className="py-3 px-4 text-muted-foreground">{c.businessType}</td>
                      <td className="py-3 px-4 text-foreground font-medium">{c.totalOrders}</td>
                      <td className="py-3 px-4 text-foreground">{Number(c.totalSpent || 0).toLocaleString()} ر.س</td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{new Date(c.createdAt).toLocaleDateString('ar-SA')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(!data?.data || data.data.length === 0) && (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Users size={40} className="mb-3 opacity-30" />
                  <p>لا يوجد عملاء</p>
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

