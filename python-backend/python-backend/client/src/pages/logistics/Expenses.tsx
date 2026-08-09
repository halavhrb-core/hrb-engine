import { DollarSign } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function Expenses() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><DollarSign className="w-6 h-6 text-red-600" />المصروفات التشغيلية</h1>
      <EmptyState icon="chart" title="لا توجد مصروفات مسجلة" description="سيتم تسجيل المصروفات تلقائياً عند إنشاء رحلات وربط الوقود والصيانة" />
    </div>
  );
}
