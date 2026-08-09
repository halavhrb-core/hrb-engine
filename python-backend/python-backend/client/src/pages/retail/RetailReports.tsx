import { FileText } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function RetailReports() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="w-6 h-6 text-blue-600" />تقارير التجزئة</h1>
      <EmptyState icon="chart" title="لا توجد تقارير" description="ستتوفر التقارير عند وجود بيانات مبيعات كافية" />
    </div>
  );
}
