import { ArrowLeftRight } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function InventoryMovements() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><ArrowLeftRight className="w-6 h-6 text-blue-600" />حركات المخزون</h1>
      <EmptyState icon="package" title="لا توجد حركات" description="ستظهر حركات الإدخال والإخراج عند تسجيل عمليات المخزون" />
    </div>
  );
}
