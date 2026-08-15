import { useState } from 'react';
import { Users, Plus, X, Loader2 } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { EmptyState } from '@/components/EmptyState';

export default function Drivers() {
  const { data, isLoading, refetch } = trpc.drivers.list.useQuery({ page: 1, limit: 50 });
  const drivers = data?.data;
  const createMutation = trpc.drivers.create.useMutation({ onSuccess: () => { refetch(); setShowForm(false); } });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', nationalId: '', licenseType: 'رخصة نقل ثقيل' });

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); createMutation.mutate({ name: form.name, phone: form.phone, nationalId: form.nationalId || undefined, licenseType: form.licenseType }); };
  const statusLabel = (s: string | null) => ({ available: 'متاح', on_trip: 'في رحلة', off_duty: 'خارج الخدمة', suspended: 'موقوف' }[s ?? ''] ?? s ?? '—');
  const statusColor = (s: string | null) => ({ available: 'bg-green-100 text-green-800', on_trip: 'bg-blue-100 text-blue-800', off_duty: 'bg-gray-100 text-gray-600' }[s ?? ''] ?? 'bg-gray-100 text-gray-600');

  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold flex items-center gap-2"><Users className="w-6 h-6 text-blue-600" />إدارة السائقين</h1><button onClick={() => setShowForm(true)} className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-blue-700 transition-all active:scale-[0.97]"><Plus className="w-4 h-4" />إضافة سائق</button></div>
      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div> :
       (drivers ?? []).length === 0 ? <EmptyState icon="users" title="لا يوجد سائقون" description="أضف أول سائق لبدء إدارة فريقك" action={<button onClick={() => setShowForm(true)} className="bg-blue-600 text-white px-4 py-2 rounded-lg">إضافة سائق</button>} /> :
       <div className="bg-white rounded-xl shadow overflow-hidden"><table className="w-full text-sm">
        <thead className="bg-gray-50"><tr><th className="px-4 py-3 text-right font-medium text-gray-600">الاسم</th><th className="px-4 py-3 text-right font-medium text-gray-600">الجوال</th><th className="px-4 py-3 text-right font-medium text-gray-600">نوع الرخصة</th><th className="px-4 py-3 text-right font-medium text-gray-600">الحالة</th></tr></thead>
        <tbody>{(drivers ?? []).map(d => <tr key={d.id} className="border-t hover:bg-gray-50 transition-colors"><td className="px-4 py-3 font-medium">{d.name}</td><td className="px-4 py-3 font-mono text-xs">{d.phone}</td><td className="px-4 py-3">{d.licenseType ?? '—'}</td><td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColor(d.status)}`}>{statusLabel(d.status)}</span></td></tr>)}</tbody>
       </table></div>}
      {showForm && <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}><div className="bg-white rounded-xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center"><h2 className="text-lg font-bold">إضافة سائق</h2><button onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-100 rounded"><X className="w-5 h-5" /></button></div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div><label className="text-sm font-medium text-gray-700">الاسم الكامل</label><input value={form.name} onChange={e => setForm(f => ({...f, name: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" required /></div>
          <div><label className="text-sm font-medium text-gray-700">رقم الجوال</label><input value={form.phone} onChange={e => setForm(f => ({...f, phone: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" required placeholder="05XXXXXXXX" /></div>
          <div><label className="text-sm font-medium text-gray-700">رقم الهوية</label><input value={form.nationalId} onChange={e => setForm(f => ({...f, nationalId: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" placeholder="10 أرقام" /></div>
          <div><label className="text-sm font-medium text-gray-700">نوع الرخصة</label><select value={form.licenseType} onChange={e => setForm(f => ({...f, licenseType: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none"><option>رخصة نقل ثقيل</option><option>رخصة نقل متوسط</option><option>رخصة نقل خفيف</option><option>رخصة خاصة</option></select></div>
          <button type="submit" disabled={createMutation.isPending} className="w-full bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-all active:scale-[0.97] font-medium">{createMutation.isPending ? 'جاري الإضافة...' : 'إضافة السائق'}</button>
        </form>
      </div></div>}
    </div>
  );
}
