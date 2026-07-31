import { FolderOpen } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function ProjectsDashboard() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><FolderOpen className="w-6 h-6 text-blue-600" />إدارة المشاريع</h1>
      <EmptyState icon="document" title="لا توجد مشاريع" description="أنشئ مشاريع لتتبع عقود النقل طويلة المدى مع العملاء" />
    </div>
  );
}

