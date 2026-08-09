import { Loader2, Truck, Users, Package, MapPin, DollarSign, BarChart3, Shield, Activity } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import FastApiDashboard from '@/components/FastApiDashboard';

function NodeDashboard() {
  const { data: kpis, isLoading } = trpc.dashboard.kpis.useQuery();
  const { data: recentShipments } = trpc.dashboard.recentShipments.useQuery();

  const cards = [
    { label: 'المركبات', value: kpis?.vehicles ?? 0, icon: Truck, color: 'bg-blue-500' },
    { label: 'السائقون', value: kpis?.drivers ?? 0, icon: Users, color: 'bg-green-500' },
    { label: 'الشحنات', value: kpis?.shipments ?? 0, icon: Package, color: 'bg-purple-500' },
    { label: 'الرحلات', value: kpis?.trips ?? 0, icon: MapPin, color: 'bg-indigo-500' },
    { label: 'العملاء', value: kpis?.customers ?? 0, icon: Users, color: 'bg-orange-500' },
    { label: 'الإيرادات', value: kpis?.revenue ?? 0, icon: DollarSign, color: 'bg-emerald-500' },
  ];

  const statusLabel = (s: string | null) => ({ draft: 'مسودة', in_transit: 'في الطريق', delivered: 'تم التسليم', pending_approval: 'بانتظار' }[s ?? ''] ?? s ?? '—');

  return (
    <div className="p-4 md:p-6 space-y-6" dir="rtl">
      {/* Insurance Banner */}
      <div className="bg-gradient-to-l from-blue-700 to-blue-900 rounded-xl p-4 text-white">
        <div className="flex items-center gap-3">
          <Shield className="w-8 h-8 text-blue-200" />
          <div><h3 className="font-bold text-sm">تأمين بضائع — مليون ريال</h3><p className="text-blue-200 text-xs">وثيقة مسؤولية الناقل البري المفتوحة — نشطة</p></div>
          <div className="mr-auto text-left"><p className="text-2xl font-bold">1,000,000</p><p className="text-blue-200 text-xs">ريال سعودي</p></div>
        </div>
      </div>

      <div className="flex items-center gap-2"><BarChart3 className="w-6 h-6 text-blue-600" /><h1 className="text-2xl font-bold">لوحة التحكم</h1></div>
      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div> :
      <>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {cards.map(c => <div key={c.label} className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 flex flex-col items-center gap-2 hover:shadow-md transition-shadow">
            <div className={`w-10 h-10 rounded-lg ${c.color} flex items-center justify-center`}><c.icon className="w-5 h-5 text-white" /></div>
            <span className="text-2xl font-bold text-gray-900">{c.value.toLocaleString('ar-SA')}</span>
            <span className="text-xs text-gray-500">{c.label}</span>
          </div>)}
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center gap-2 mb-3"><Activity className="w-4 h-4 text-blue-600" /><h2 className="font-bold text-sm">آخر الشحنات</h2></div>
          {(recentShipments ?? []).length === 0 ? <p className="text-gray-400 text-center py-6">لا توجد شحنات بعد — أنشئ أول شحنة من صفحة الشحنات</p> :
          <table className="w-full text-sm"><thead className="bg-gray-50"><tr><th className="px-3 py-2 text-right font-medium text-gray-600">الرقم</th><th className="px-3 py-2 text-right font-medium text-gray-600">من</th><th className="px-3 py-2 text-right font-medium text-gray-600">إلى</th><th className="px-3 py-2 text-right font-medium text-gray-600">الحالة</th></tr></thead>
          <tbody>{(recentShipments ?? []).slice(0, 5).map(s => <tr key={s.id} className="border-t hover:bg-gray-50"><td className="px-3 py-2 font-mono text-xs">{s.shipmentNumber}</td><td className="px-3 py-2">{s.originCity}</td><td className="px-3 py-2">{s.destinationCity}</td><td className="px-3 py-2 text-xs">{statusLabel(s.status)}</td></tr>)}</tbody></table>}
        </div>
      </>}
    </div>
  );
}

export default function Dashboard() {
  if (localStorage.getItem('hrb_auth_backend') === 'fastapi') return <FastApiDashboard />;
  return <NodeDashboard />;
}
