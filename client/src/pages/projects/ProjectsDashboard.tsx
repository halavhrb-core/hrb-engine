import { FolderOpen } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

export default function ProjectsDashboard() {
  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <FolderOpen className="h-6 w-6 text-blue-600" />
        المقاولات والمشاريع
      </h1>
      <EmptyState
        icon="document"
        title="لا توجد مشاريع"
        description="أنشئ مشروعًا لإدارة العقد والجدول والكميات والموارد والمستخلصات والجودة والسلامة"
      />
    </div>
  );
}
