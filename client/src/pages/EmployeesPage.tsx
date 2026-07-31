import { useState } from "react";
import HRBLayout from "@/components/HRBLayout";
import { trpc } from "@/lib/trpc";
import { Search, UserCheck } from "lucide-react";
import { Input } from "@/components/ui/input";

const roleLabels: Record<string, string> = { driver: "سائق", admin: "مدير", dispatcher: "مرسل", mechanic: "ميكانيكي", accountant: "محاسب" };
const statusLabels: Record<string, string> = { active: "نشط", inactive: "غير نشط", on_leave: "إجازة" };

export default function EmployeesPage() {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = trpc.employees.list.useQuery({ page, limit: 20, search, role });

  return (
    <HRBLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">إدارة الموظفين</h1>
          <p className="text-muted-foreground text-sm mt-1">{data?.total || 0} موظف إجمالاً</p>
        </div>

        <div className="hrb-card p-4 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="بحث بالاسم أو الهاتف..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pr-9 bg-secondary border-border" />
          </div>
          <select value={role} onChange={e => { setRole(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-lg bg-secondary border border-border text-sm text-foreground">
            <option value="">كل الأدوار</option>
            <option value="driver">سائق</option>
            <option value="admin">مدير</option>
            <option value="dispatcher">مرسل</option>
            <option value="mechanic">ميكانيكي</option>
            <option value="accountant">محاسب</option>
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {isLoading ? Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="hrb-card p-5 animate-pulse">
              <div className="h-4 bg-secondary rounded w-3/4 mb-3" />
              <div className="h-3 bg-secondary rounded w-1/2" />
            </div>
          )) : (data?.data || []).map((e: any) => (
            <div key={e.id} className="hrb-card p-5 hover:border-primary/30 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                  {e.name?.charAt(0) || '?'}
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium status-${e.status}`}>
                  {statusLabels[e.status] || e.status}
                </span>
              </div>
              <p className="font-bold text-foreground">{e.name}</p>
              <p className="text-sm text-primary/80">{roleLabels[e.role] || e.role}</p>
              <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                <p>{e.phone}</p>
                {e.licenseNumber && <p>رخصة: {e.licenseNumber}</p>}
                <p>الراتب: {Number(e.salary || 0).toLocaleString()} ر.س</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </HRBLayout>
  );
}

