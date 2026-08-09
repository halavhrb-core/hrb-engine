import { Package } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function DeadStock() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Package className="w-6 h-6 text-blue-600" />المخزون الراكد</h1>
      <EmptyState icon="package" title="لا يوجد مخزون راكد" description="سيتم تحديد الأصناف الراكدة تلقائياً بناءً على حركة المخزون" />
    </div>
  );
}
