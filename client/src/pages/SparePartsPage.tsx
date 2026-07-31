import { useState } from "react";
import HRBLayout from "@/components/HRBLayout";
import { trpc } from "@/lib/trpc";
import { Search, Wrench, AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";

export default function SparePartsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = trpc.spareParts.list.useQuery({ page, limit: 50, search });

  return (
    <HRBLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">مخزون قطع الغيار</h1>
          <p className="text-muted-foreground text-sm mt-1">{data?.total || 0} قطعة إجمالاً</p>
        </div>

        <div className="hrb-card p-4">
          <div className="relative">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="بحث بالاسم أو رقم القطعة أو الفئة..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pr-9 bg-secondary border-border" />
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
                    {["رقم القطعة","الاسم","الفئة","الكمية","الحد الأدنى","سعر الوحدة","القيمة الإجمالية","الحالة"].map(h => (
                      <th key={h} className="text-right py-3 px-4 text-muted-foreground font-medium whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data?.data || []).map((p: any) => {
                    const lowStock = Number(p.quantity) <= Number(p.minStock);
                    return (
                      <tr key={p.id} className="border-b border-border/50 hover:bg-secondary/20 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs text-primary">{p.partNumber}</td>
                        <td className="py-3 px-4 text-foreground">{p.name}</td>
                        <td className="py-3 px-4 text-muted-foreground">{p.category}</td>
                        <td className="py-3 px-4">
                          <span className={`font-semibold ${lowStock ? 'text-red-400' : 'text-green-400'}`}>{p.quantity}</span>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">{p.minStock}</td>
                        <td className="py-3 px-4 text-foreground">{Number(p.unitPrice).toLocaleString()} ر.س</td>
                        <td className="py-3 px-4 text-foreground">{(Number(p.quantity) * Number(p.unitPrice)).toLocaleString()} ر.س</td>
                        <td className="py-3 px-4">
                          {lowStock ? (
                            <span className="flex items-center gap-1 text-xs text-red-400">
                              <AlertTriangle size={12} /> مخزون منخفض
                            </span>
                          ) : (
                            <span className="text-xs text-green-400">متوفر</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </HRBLayout>
  );
}

