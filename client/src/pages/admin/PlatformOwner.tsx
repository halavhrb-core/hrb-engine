import { Shield } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function PlatformOwner() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Shield className="w-6 h-6 text-blue-600" />إدارة المنصة</h1>
      <EmptyState icon="alert" title="لوحة إدارة المنصة" description="هذه اللوحة مخصصة لمالك المنصة لإدارة المستأجرين" />
    </div>
  );
}
