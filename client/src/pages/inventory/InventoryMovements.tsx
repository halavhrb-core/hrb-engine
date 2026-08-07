import { ArrowLeftRight } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { useLocation } from 'wouter';

export default function InventoryMovements() {
  const [, navigate] = useLocation();
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><ArrowLeftRight className="w-6 h-6 text-blue-600" />حركات المخزون</h1>
      <EmptyState icon="package" title="لا توجد حركات" description="ستظهر حركات الإدخال والإخراج عند تسجيل عمليات المخزون" action={<button onClick={() => navigate("/sectors/inventory")} className="mt-2 px-4 py-2 rounded-xl text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-all active:scale-95">تسجيل حركة</button>} />
    </div>
  );
}
