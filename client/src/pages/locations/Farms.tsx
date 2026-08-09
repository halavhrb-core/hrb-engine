import { Trees } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function Farms() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Trees className="w-6 h-6 text-blue-600" />المزارع</h1>
      <EmptyState icon="package" title="لا توجد مزارع مسجلة" description="أضف مزارع التوريد لربطها بعمليات النقل" />
    </div>
  );
}
