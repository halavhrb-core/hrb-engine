import { BarChart3 } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function AnalyticsDashboard() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart3 className="w-6 h-6 text-blue-600" />التحليلات والتقارير</h1>
      <EmptyState icon="chart" title="لا توجد بيانات كافية للتحليل" description="ستتوفر التحليلات عند وجود بيانات شحنات ورحلات كافية (10+ عمليات)" />
    </div>
  );
}
