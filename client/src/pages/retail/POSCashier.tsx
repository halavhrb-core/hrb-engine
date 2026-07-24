import { CreditCard } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function POSCashier() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><CreditCard className="w-6 h-6 text-blue-600" />نقطة البيع</h1>
      <EmptyState icon="chart" title="نقطة البيع غير مفعلة" description="سيتم تفعيل نقطة البيع عند إعداد المنتجات والأسعار" />
    </div>
  );
}
