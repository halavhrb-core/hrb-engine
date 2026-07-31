import { useMemo } from "react";
import HRBLayout from "@/components/HRBLayout";
import { trpc } from "@/lib/trpc";
import { Package, Truck, Users, DollarSign, TrendingUp, AlertCircle, CheckCircle, Clock } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from "recharts";

function StatCard({ title, value, sub, icon: Icon, color }: { title: string; value: string | number; sub?: string; icon: React.ElementType; color: string }) {
  return (
    <div className="hrb-card p-5">
      <div className="flex items-start justify-between mb-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>
          <Icon size={20} className="text-white" />
        </div>
      </div>
      <p className="text-2xl font-bold text-foreground mb-1">{value}</p>
      <p className="text-sm font-medium text-foreground/80">{title}</p>
      {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
    </div>
  );
}

export default function Dashboard() {
  const { data, isLoading } = trpc.dashboard.stats.useQuery();

  const chartData = useMemo(() => {
    if (!data?.monthlyRevenue) return [];
    return (data.monthlyRevenue as any[]).map((r: any) => ({
      month: r.month,
      revenue: Number(r.revenue) / 1000,
      count: Number(r.count),
    }));
  }, [data]);

  if (isLoading) return (
    <HRBLayout>
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    </HRBLayout>
  );

  const s = data?.shipmentStats as any;
  const v = data?.vehicleStats as any;
  const c = data?.customerStats as any;
  const inv = data?.invoiceStats as any;

  return (
    <HRBLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">لوحة التحكم الرئيسية</h1>
          <p className="text-muted-foreground text-sm mt-1">منصة HRB Engine — برق غيث اللوجستية</p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="إجمالي الشحنات" value={s?.total || 0} sub={`${s?.inTransit || 0} قيد التنفيذ`} icon={Package} color="bg-blue-500" />
          <StatCard title="المركبات النشطة" value={`${v?.active || 0} / ${v?.total || 0}`} sub={`${v?.maintenance || 0} في الصيانة`} icon={Truck} color="bg-green-500" />
          <StatCard title="العملاء" value={c?.total || 0} sub="عميل مسجل" icon={Users} color="bg-purple-500" />
          <StatCard title="الإيرادات المحصّلة" value={`${((Number(inv?.paidRevenue) || 0) / 1000).toFixed(0)}K ر.س`} sub={`${inv?.overdueCount || 0} فاتورة متأخرة`} icon={DollarSign} color="bg-amber-500" />
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 hrb-card p-5">
            <h3 className="font-semibold text-foreground mb-4">الإيرادات الشهرية (آلاف ر.س)</h3>
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="oklch(0.62 0.22 255)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="oklch(0.62 0.22 255)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.22 0.02 240)" />
                  <XAxis dataKey="month" tick={{ fill: "oklch(0.55 0.015 240)", fontSize: 11 }} />
                  <YAxis tick={{ fill: "oklch(0.55 0.015 240)", fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: "oklch(0.13 0.018 240)", border: "1px solid oklch(0.22 0.02 240)", borderRadius: "8px" }} />
                  <Area type="monotone" dataKey="revenue" stroke="oklch(0.62 0.22 255)" fill="url(#rev)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-52 flex items-center justify-center text-muted-foreground text-sm">لا توجد بيانات كافية</div>
            )}
          </div>

          <div className="hrb-card p-5">
            <h3 className="font-semibold text-foreground mb-4">حالة الشحنات</h3>
            <div className="space-y-3">
              {[
                { label: "قيد التنفيذ", value: s?.inTransit || 0, icon: Clock, color: "text-blue-400" },
                { label: "مكتملة", value: s?.delivered || 0, icon: CheckCircle, color: "text-green-400" },
                { label: "معلقة", value: s?.pending || 0, icon: AlertCircle, color: "text-yellow-400" },
                { label: "ملغاة", value: s?.cancelled || 0, icon: AlertCircle, color: "text-red-400" },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <item.icon size={15} className={item.color} />
                    <span className="text-sm text-muted-foreground">{item.label}</span>
                  </div>
                  <span className="font-semibold text-foreground">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Recent Shipments */}
        <div className="hrb-card p-5">
          <h3 className="font-semibold text-foreground mb-4">آخر الشحنات</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">رقم التتبع</th>
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">العميل</th>
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">المصدر</th>
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">الوجهة</th>
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentShipments as any[] || []).map((s: any, i: number) => (
                  <tr key={i} className="border-b border-border/50 hover:bg-secondary/30 transition-colors">
                    <td className="py-2.5 px-3 font-mono text-xs text-primary">{s.trackingNumber}</td>
                    <td className="py-2.5 px-3 text-foreground">{s.customerName || '—'}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{s.origin}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{s.destination}</td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium status-${s.status}`}>
                        {s.status === 'in_transit' ? 'قيد التنفيذ' : s.status === 'delivered' ? 'مكتمل' : s.status === 'pending' ? 'معلق' : 'ملغى'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </HRBLayout>
  );
}

