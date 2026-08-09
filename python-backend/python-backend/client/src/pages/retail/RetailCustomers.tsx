import { Users } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function RetailCustomers() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="w-6 h-6 text-blue-600" />عملاء التجزئة</h1>
      <EmptyState icon="users" title="لا يوجد عملاء تجزئة" description="سيتم تسجيل العملاء تلقائياً عند إتمام عمليات البيع" />
    </div>
  );
}
