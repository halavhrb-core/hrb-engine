import { Trees } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

export default function Farms() {
  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Trees className="h-6 w-6 text-blue-600" />
        الإنتاج الميداني
      </h1>
      <EmptyState
        icon="package"
        title="لا توجد بيانات إنتاج ميداني"
        description="هذه الإضافة لا تُعرض تلقائيًا حتى يتوفر محرك إنتاج ميداني فعلي وبيانات مرتبطة بالمؤسسة"
      />
    </div>
  );
}
