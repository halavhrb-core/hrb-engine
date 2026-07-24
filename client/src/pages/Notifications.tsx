import { Bell } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function Notifications() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Bell className="w-6 h-6 text-blue-600" />الإشعارات</h1>
      <EmptyState icon="alert" title="لا توجد إشعارات" description="ستظهر الإشعارات عند وجود تحديثات أو أحداث جديدة" />
    </div>
  );
}
