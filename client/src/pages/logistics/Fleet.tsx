import { useState } from 'react';
import { Truck, Plus, Search, X, CheckCircle, Loader2 } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { EmptyState } from '@/components/EmptyState';

export default function Fleet() {
  const { data, isLoading, refetch } = trpc.vehicles.list.useQuery({ page: 1, limit: 50 });
  const vehicles = data?.data;
  const createMutation = trpc.vehicles.create.useMutation({ onSuccess: () => { refetch(); setShowForm(false); setSuccessMsg('تمت إضافة المركبة بنجاح'); setTimeout(() => setSuccessMsg(''), 3000); } });
  const [showForm, setShowForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [form, setForm] = useState({ plate1: '', plate2: '', plate3: '', plateNum: '', type: 'شاحنة ثقيلة', make: '', model: '', year: '', color: '' });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const plateNumber = `${form.plate1} ${form.plate2} ${form.plate3} ${form.plateNum}`.trim();
    createMutation.mutate({ plateNumber, vehicleType: form.type, make: form.make || undefined, model: form.model || undefined, year: form.year ? parseInt(form.year) : undefined, color: form.color || undefined });
  };

  const filtered = (vehicles ?? []).filter(v => !searchQuery || v.plateNumber?.includes(searchQuery) || v.type?.includes(searchQuery));
  const statusLabel = (s: string | null) => ({ active: 'نشطة', maintenance: 'صيانة', inactive: 'متوقفة', decommissioned: 'خارج الخدمة' }[s ?? ''] ?? s ?? '—');
  const statusColor = (s: string | null) => ({ active: 'bg-green-100 text-green-800', maintenance: 'bg-yellow-100 text-yellow-800', inactive: 'bg-gray-100 text-gray-800' }[s ?? ''] ?? 'bg-gray-100 text-gray-600');

  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      {successMsg && <div className="bg-green-50 border border-green-200 rounded-lg p-3 flex items-center gap-2 text-green-700"><CheckCircle className="w-5 h-5" />{successMsg}</div>}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold flex items-center gap-2"><Truck className="w-6 h-6 text-blue-600" />إدارة الأسطول</h1>
        <button onClick={() => setShowForm(true)} className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-blue-700 transition-all active:scale-[0.97]"><Plus className="w-4 h-4" />إضافة مركبة</button>
      </div>
      <div className="relative"><Search className="absolute right-3 top-3 w-4 h-4 text-gray-400" /><input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="بحث باللوحة أو النوع..." className="w-full pr-10 pl-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" /></div>

      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div> :
       filtered.length === 0 ? <EmptyState icon="truck" title="لا توجد مركبات" description="أضف أول مركبة لبدء إدارة أسطولك" action={<button onClick={() => setShowForm(true)} className="bg-blue-600 text-white px-4 py-2 rounded-lg">إضافة مركبة</button>} /> :
       <div className="bg-white rounded-xl shadow overflow-hidden"><table className="w-full text-sm">
        <thead className="bg-gray-50"><tr><th className="px-4 py-3 text-right font-medium text-gray-600">اللوحة</th><th className="px-4 py-3 text-right font-medium text-gray-600">النوع</th><th className="px-4 py-3 text-right font-medium text-gray-600">الشركة</th><th className="px-4 py-3 text-right font-medium text-gray-600">الموديل</th><th className="px-4 py-3 text-right font-medium text-gray-600">الحالة</th></tr></thead>
        <tbody>{filtered.map(v => <tr key={v.id} className="border-t hover:bg-gray-50 transition-colors"><td className="px-4 py-3 font-medium">{v.plateNumber}</td><td className="px-4 py-3">{v.type}</td><td className="px-4 py-3">{v.make ?? '—'}</td><td className="px-4 py-3">{v.model ?? '—'}</td><td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColor(v.status)}`}>{statusLabel(v.status)}</span></td></tr>)}</tbody>
       </table></div>}

      {showForm && <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}><div className="bg-white rounded-xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center"><h2 className="text-lg font-bold">إضافة مركبة جديدة</h2><button onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-100 rounded"><X className="w-5 h-5" /></button></div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div><label className="text-sm font-medium text-gray-700">رقم اللوحة</label><div className="grid grid-cols-4 gap-2 mt-1"><input value={form.plate1} onChange={e => setForm(f => ({...f, plate1: e.target.value}))} placeholder="أ" className="border rounded-lg p-2 text-center focus:ring-2 focus:ring-blue-500 outline-none" maxLength={1} required /><input value={form.plate2} onChange={e => setForm(f => ({...f, plate2: e.target.value}))} placeholder="ب" className="border rounded-lg p-2 text-center focus:ring-2 focus:ring-blue-500 outline-none" maxLength={1} required /><input value={form.plate3} onChange={e => setForm(f => ({...f, plate3: e.target.value}))} placeholder="ج" className="border rounded-lg p-2 text-center focus:ring-2 focus:ring-blue-500 outline-none" maxLength={1} required /><input value={form.plateNum} onChange={e => setForm(f => ({...f, plateNum: e.target.value}))} placeholder="1234" className="border rounded-lg p-2 text-center focus:ring-2 focus:ring-blue-500 outline-none" maxLength={4} required /></div></div>
          <div><label className="text-sm font-medium text-gray-700">النوع</label><select value={form.type} onChange={e => setForm(f => ({...f, type: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none"><option>شاحنة ثقيلة</option><option>شاحنة متوسطة</option><option>فان نقل</option><option>مقطورة</option><option>سيارة خفيفة</option><option>تريلا</option></select></div>
          <div className="grid grid-cols-2 gap-2"><div><label className="text-sm font-medium text-gray-700">الشركة المصنعة</label><input value={form.make} onChange={e => setForm(f => ({...f, make: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" placeholder="مرسيدس" /></div><div><label className="text-sm font-medium text-gray-700">الموديل</label><input value={form.model} onChange={e => setForm(f => ({...f, model: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" placeholder="أكتروس" /></div></div>
          <div className="grid grid-cols-2 gap-2"><div><label className="text-sm font-medium text-gray-700">السنة</label><input type="number" value={form.year} onChange={e => setForm(f => ({...f, year: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" placeholder="2024" /></div><div><label className="text-sm font-medium text-gray-700">اللون</label><input value={form.color} onChange={e => setForm(f => ({...f, color: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" placeholder="أبيض" /></div></div>
          <button type="submit" disabled={createMutation.isPending} className="w-full bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-all active:scale-[0.97] font-medium">{createMutation.isPending ? 'جاري الإضافة...' : 'إضافة المركبة'}</button>
        </form>
      </div></div>}
    </div>
  );
}
