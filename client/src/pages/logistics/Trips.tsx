import DispatchPreview from "./DispatchPreview";
import { Loader2, MapPin } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { EmptyState } from '@/components/EmptyState';

export default function Trips() {
  const { data, isLoading, isError } = trpc.trips.list.useQuery({ page: 1, limit: 50 });
  const trips = data?.data;
  const statusLabel = (s: string | null) => ({ planned: 'مخططة', in_progress: 'جارية', completed: 'مكتملة', cancelled: 'ملغاة' }[s ?? ''] ?? s ?? '—');
  const statusColor = (s: string | null) => ({ planned: 'bg-yellow-100 text-yellow-800', in_progress: 'bg-blue-100 text-blue-800', completed: 'bg-green-100 text-green-800', cancelled: 'bg-red-100 text-red-800' }[s ?? ''] ?? 'bg-gray-100 text-gray-600');

  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><MapPin className="w-6 h-6 text-indigo-600" />إدارة الرحلات</h1>
      <DispatchPreview />
      {isError ? <p role="alert">تعذّر تحميل الرحلات.</p> : isLoading ? <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div> :
       (trips ?? []).length === 0 ? <EmptyState icon="truck" title="لا توجد رحلات" description="ستظهر الرحلات هنا عند إسناد الشحنات للمركبات والسائقين" /> :
       <div className="bg-white rounded-xl shadow overflow-hidden"><table className="w-full text-sm">
        <thead className="bg-gray-50"><tr><th className="px-4 py-3 text-right font-medium text-gray-600">معرّف الرحلة</th><th className="px-4 py-3 text-right font-medium text-gray-600">من</th><th className="px-4 py-3 text-right font-medium text-gray-600">إلى</th><th className="px-4 py-3 text-right font-medium text-gray-600">الحالة</th></tr></thead>
        <tbody>{(trips ?? []).map(t => <tr key={t.id} className="border-t hover:bg-gray-50 transition-colors"><td className="px-4 py-3 font-mono text-xs">{t.id}</td><td className="px-4 py-3">{t.origin ?? '—'}</td><td className="px-4 py-3">{t.destination ?? '—'}</td><td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColor(t.status)}`}>{statusLabel(t.status)}</span></td></tr>)}</tbody>
       </table></div>}
    </div>
  );
}
