import { Warehouse } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function Warehouses() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Warehouse className="w-6 h-6 text-blue-600" />المستودعات</h1>
      <EmptyState icon="package" title="لا توجد مستودعات مسجلة" description="أضف مستودعاتك لإدارة المخزون والتوزيع" />
    </div>
  );
}
