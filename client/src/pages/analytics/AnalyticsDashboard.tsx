import { BarChart3 } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

export default function AnalyticsDashboard() {
  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <BarChart3 className="h-6 w-6 text-blue-600" />
        التحليلات المؤسسية
      </h1>
      <EmptyState
        icon="chart"
        title="لا توجد بيانات كافية للتحليل"
        description="ستظهر التحليلات عند توفر سجلات تشغيلية ومالية فعلية ضمن الوحدات المفعلة للمؤسسة"
      />
    </div>
  );
}
