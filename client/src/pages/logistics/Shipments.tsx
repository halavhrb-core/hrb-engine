import { useState } from 'react';
import { Package, Plus, X, Loader2, Shield } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { EmptyState } from '@/components/EmptyState';

export default function Shipments() {
  const { data: shipments, isLoading, refetch } = trpc.shipments.list.useQuery();
  const createMutation = trpc.shipments.create.useMutation({ onSuccess: () => { refetch(); setShowForm(false); } });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ customerId: '', originCity: '', destinationCity: '', cargoType: '', weightKg: '', declaredValue: '' });

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); createMutation.mutate({ customerId: parseInt(form.customerId) || 1, originCity: form.originCity, destinationCity: form.destinationCity, cargoType: form.cargoType || undefined, weightKg: form.weightKg ? parseFloat(form.weightKg) : undefined, declaredValue: form.declaredValue ? parseFloat(form.declaredValue) : undefined }); };
  const statusLabel = (s: string | null) => ({ draft: 'مسودة', pending_approval: 'بانتظار الموافقة', approved: 'معتمدة', assigned: 'مسندة', in_transit: 'في الطريق', delivered: 'تم التسليم', pod_confirmed: 'مؤكدة', invoiced: 'مفوترة', closed: 'مغلقة', cancelled: 'ملغاة' }[s ?? ''] ?? s ?? '—');
  const statusColor = (s: string | null) => ({ in_transit: 'bg-blue-100 text-blue-800', delivered: 'bg-green-100 text-green-800', pending_approval: 'bg-yellow-100 text-yellow-800', cancelled: 'bg-red-100 text-red-800', draft: 'bg-gray-100 text-gray-700' }[s ?? ''] ?? 'bg-gray-100 text-gray-600');

  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold flex items-center gap-2"><Package className="w-6 h-6 text-purple-600" />إدارة الشحنات</h1><button onClick={() => setShowForm(true)} className="bg-purple-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-purple-700 transition-all active:scale-[0.97]"><Plus className="w-4 h-4" />شحنة جديدة</button></div>
      <div className="bg-green-50 border border-green-200 rounded-lg p-3 flex items-center gap-2"><Shield className="w-5 h-5 text-green-600" /><p className="text-sm text-green-700">تأمين مسؤولية الناقل نشط — سقف 1,000,000 ر.س — تفعيل تلقائي لكل شحنة</p></div>
      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-purple-600" /></div> :
       (shipments ?? []).length === 0 ? <EmptyState icon="package" title="لا توجد شحنات" description="أنشئ أول شحنة لبدء عمليات النقل" action={<button onClick={() => setShowForm(true)} className="bg-purple-600 text-white px-4 py-2 rounded-lg">إنشاء شحنة</button>} /> :
       <div className="bg-white rounded-xl shadow overflow-hidden"><table className="w-full text-sm">
        <thead className="bg-gray-50"><tr><th className="px-4 py-3 text-right font-medium text-gray-600">رقم الشحنة</th><th className="px-4 py-3 text-right font-medium text-gray-600">من</th><th className="px-4 py-3 text-right font-medium text-gray-600">إلى</th><th className="px-4 py-3 text-right font-medium text-gray-600">نوع البضاعة</th><th className="px-4 py-3 text-right font-medium text-gray-600">القيمة</th><th className="px-4 py-3 text-right font-medium text-gray-600">الحالة</th></tr></thead>
        <tbody>{(shipments ?? []).map(s => <tr key={s.id} className="border-t hover:bg-gray-50 transition-colors"><td className="px-4 py-3 font-mono text-xs font-medium">{s.shipmentNumber}</td><td className="px-4 py-3">{s.originCity}</td><td className="px-4 py-3">{s.destinationCity}</td><td className="px-4 py-3">{s.cargoType ?? '—'}</td><td className="px-4 py-3">{s.declaredValue ? `${Number(s.declaredValue).toLocaleString('ar-SA')} ر.س` : '—'}</td><td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColor(s.status)}`}>{statusLabel(s.status)}</span></td></tr>)}</tbody>
       </table></div>}
      {showForm && <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}><div className="bg-white rounded-xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center"><h2 className="text-lg font-bold">شحنة جديدة</h2><button onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-100 rounded"><X className="w-5 h-5" /></button></div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-2"><div><label className="text-sm font-medium text-gray-700">مدينة الشحن</label><input value={form.originCity} onChange={e => setForm(f => ({...f, originCity: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" required placeholder="الرياض" /></div><div><label className="text-sm font-medium text-gray-700">مدينة التسليم</label><input value={form.destinationCity} onChange={e => setForm(f => ({...f, destinationCity: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" required placeholder="جدة" /></div></div>
          <div><label className="text-sm font-medium text-gray-700">نوع البضاعة</label><input value={form.cargoType} onChange={e => setForm(f => ({...f, cargoType: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" placeholder="مواد غذائية" /></div>
          <div className="grid grid-cols-2 gap-2"><div><label className="text-sm font-medium text-gray-700">الوزن (كجم)</label><input type="number" value={form.weightKg} onChange={e => setForm(f => ({...f, weightKg: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" /></div><div><label className="text-sm font-medium text-gray-700">القيمة (ر.س)</label><input type="number" value={form.declaredValue} onChange={e => setForm(f => ({...f, declaredValue: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" /></div></div>
          <button type="submit" disabled={createMutation.isPending} className="w-full bg-purple-600 text-white py-2.5 rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-all active:scale-[0.97] font-medium">{createMutation.isPending ? 'جاري الإنشاء...' : 'إنشاء الشحنة'}</button>
        </form>
      </div></div>}
    </div>
  );
}
