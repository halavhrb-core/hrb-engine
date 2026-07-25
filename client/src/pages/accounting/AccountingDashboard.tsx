import { Calculator } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

export default function AccountingDashboard() {
  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Calculator className="h-6 w-6 text-blue-600" />
        المحاسبة والمالية
      </h1>
      <EmptyState
        icon="chart"
        title="لا توجد بيانات محاسبية"
        description="ستظهر البيانات بعد إنشاء فواتير أو قيود أو مصروفات فعلية للمؤسسة"
      />
    </div>
  );
}
