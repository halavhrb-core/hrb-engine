import { ClipboardList } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function InventoryStockCount() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="w-6 h-6 text-blue-600" />الجرد</h1>
      <EmptyState icon="package" title="لا توجد عمليات جرد" description="أنشئ عملية جرد جديدة لمطابقة المخزون الفعلي" />
    </div>
  );
}
