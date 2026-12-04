import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { SandboxInvoicePanel } from "./SandboxInvoicePanel";
import { Search, FileText } from "lucide-react";
import { Input } from "@/components/ui/input";

const statusLabels: Record<string, string> = { paid: "مدفوعة", sent: "مرسلة", overdue: "متأخرة", cancelled: "ملغاة", draft: "مسودة" };

export default function InvoicesPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = trpc.invoices.list.useQuery({ page, limit: 20, search, status });

  return (
    
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">إدارة الفواتير</h1>
          <p className="text-muted-foreground text-sm mt-1">{data?.total || 0} فاتورة إجمالاً</p>
        </div>

        <SandboxInvoicePanel />

        <div className="hrb-card p-4 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="بحث برقم الفاتورة أو العميل..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pr-9 bg-secondary border-border" />
          </div>
          <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-lg bg-secondary border border-border text-sm text-foreground">
            <option value="">كل الحالات</option>
            <option value="paid">مدفوعة</option>
            <option value="sent">مرسلة</option>
            <option value="overdue">متأخرة</option>
            <option value="cancelled">ملغاة</option>
          </select>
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
                    {["رقم الفاتورة","العميل","المبلغ","الضريبة","الإجمالي","الحالة","تاريخ الاستحقاق","تاريخ الإنشاء"].map(h => (
                      <th key={h} className="text-right py-3 px-4 text-muted-foreground font-medium whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data?.data || []).map((inv: any) => (
                    <tr key={inv.id} className="border-b border-border/50 hover:bg-secondary/20 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-primary">{inv.invoiceNumber}</td>
                      <td className="py-3 px-4 text-foreground">{inv.customerName || '—'}</td>
                      <td className="py-3 px-4 text-foreground">{Number(inv.amount).toLocaleString()} ر.س</td>
                      <td className="py-3 px-4 text-muted-foreground">{Number(inv.tax).toLocaleString()} ر.س</td>
                      <td className="py-3 px-4 font-semibold text-foreground">{(Number(inv.amount) + Number(inv.tax)).toLocaleString()} ر.س</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium status-${inv.status}`}>
                          {statusLabels[inv.status] || inv.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{new Date(inv.dueDate).toLocaleDateString('ar-SA')}</td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">{new Date(inv.createdAt).toLocaleDateString('ar-SA')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(!data?.data || data.data.length === 0) && (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <FileText size={40} className="mb-3 opacity-30" />
                  <p>لا توجد فواتير</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    
  );
}

