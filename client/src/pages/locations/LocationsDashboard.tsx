import { MapPin } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function LocationsDashboard() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><MapPin className="w-6 h-6 text-blue-600" />لوحة المواقع</h1>
      <EmptyState icon="location" title="لا توجد مواقع مسجلة" description="أضف فروعك ومستودعاتك لإدارة المواقع" action={<button className="mt-2 px-4 py-2 rounded-xl text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-all active:scale-95">إضافة موقع</button>} />
    </div>
  );
}
