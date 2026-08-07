import { Warehouse } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function Warehouses() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Warehouse className="w-6 h-6 text-blue-600" />المستودعات</h1>
      <EmptyState icon="package" title="لا توجد مستودعات مسجلة" description="أضف مستودعاتك لإدارة المخزون والتوزيع" action={<button className="mt-2 px-4 py-2 rounded-xl text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-all active:scale-95">إضافة مستودع</button>} />
    </div>
  );
}
