import { Calculator } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function AccountingDashboard() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Calculator className="w-6 h-6 text-blue-600" />المحاسبة والفوترة</h1>
      <EmptyState icon="chart" title="لا توجد بيانات محاسبية" description="ستتوفر البيانات المحاسبية عند إنشاء فواتير وتسجيل مصروفات من عمليات الشحن" />
    </div>
  );
}
