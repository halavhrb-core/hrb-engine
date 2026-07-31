import { useState } from 'react';
import { Building2, Plus, X, Loader2 } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { EmptyState } from '@/components/EmptyState';

export default function Customers() {
  const { data: customers, isLoading, refetch } = trpc.customers.list.useQuery();
  const createMutation = trpc.customers.create.useMutation({ onSuccess: () => { refetch(); setShowForm(false); } });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', city: '', commercialRegNo: '' });

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); createMutation.mutate({ name: form.name, phone: form.phone || undefined, email: form.email || undefined, city: form.city || undefined, commercialRegNo: form.commercialRegNo || undefined }); };

  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold flex items-center gap-2"><Building2 className="w-6 h-6 text-green-600" />إدارة العملاء</h1><button onClick={() => setShowForm(true)} className="bg-green-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-green-700 transition-all active:scale-[0.97]"><Plus className="w-4 h-4" />إضافة عميل</button></div>
      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-green-600" /></div> :
       (customers ?? []).length === 0 ? <EmptyState icon="users" title="لا يوجد عملاء" description="أضف أول عميل لبدء إدارة علاقاتك التجارية" action={<button onClick={() => setShowForm(true)} className="bg-green-600 text-white px-4 py-2 rounded-lg">إضافة عميل</button>} /> :
       <div className="bg-white rounded-xl shadow overflow-hidden"><table className="w-full text-sm">
        <thead className="bg-gray-50"><tr><th className="px-4 py-3 text-right font-medium text-gray-600">الاسم</th><th className="px-4 py-3 text-right font-medium text-gray-600">الجوال</th><th className="px-4 py-3 text-right font-medium text-gray-600">المدينة</th><th className="px-4 py-3 text-right font-medium text-gray-600">السجل التجاري</th><th className="px-4 py-3 text-right font-medium text-gray-600">الحالة</th></tr></thead>
        <tbody>{(customers ?? []).map(c => <tr key={c.id} className="border-t hover:bg-gray-50 transition-colors"><td className="px-4 py-3 font-medium">{c.name}</td><td className="px-4 py-3 font-mono text-xs">{c.phone ?? '—'}</td><td className="px-4 py-3">{c.city ?? '—'}</td><td className="px-4 py-3">{c.commercialRegNo ?? '—'}</td><td className="px-4 py-3"><span className="px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">{c.status === 'active' ? 'نشط' : c.status ?? '—'}</span></td></tr>)}</tbody>
       </table></div>}
      {showForm && <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}><div className="bg-white rounded-xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center"><h2 className="text-lg font-bold">إضافة عميل</h2><button onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-100 rounded"><X className="w-5 h-5" /></button></div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div><label className="text-sm font-medium text-gray-700">اسم الشركة/العميل</label><input value={form.name} onChange={e => setForm(f => ({...f, name: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" required /></div>
          <div className="grid grid-cols-2 gap-2"><div><label className="text-sm font-medium text-gray-700">الجوال</label><input value={form.phone} onChange={e => setForm(f => ({...f, phone: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" /></div><div><label className="text-sm font-medium text-gray-700">البريد</label><input type="email" value={form.email} onChange={e => setForm(f => ({...f, email: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" /></div></div>
          <div className="grid grid-cols-2 gap-2"><div><label className="text-sm font-medium text-gray-700">المدينة</label><input value={form.city} onChange={e => setForm(f => ({...f, city: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" /></div><div><label className="text-sm font-medium text-gray-700">السجل التجاري</label><input value={form.commercialRegNo} onChange={e => setForm(f => ({...f, commercialRegNo: e.target.value}))} className="w-full border rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none" /></div></div>
          <button type="submit" disabled={createMutation.isPending} className="w-full bg-green-600 text-white py-2.5 rounded-lg hover:bg-green-700 disabled:opacity-50 transition-all active:scale-[0.97] font-medium">{createMutation.isPending ? 'جاري الإضافة...' : 'إضافة العميل'}</button>
        </form>
      </div></div>}
    </div>
  );
}
