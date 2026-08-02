import { Users } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import HRBLayout from '@/components/HRBLayout';
export default function LogisticsCustomers() {
  return (
    <HRBLayout>
      <div className="p-4 md:p-6 space-y-4" dir="rtl">
        <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="w-6 h-6 text-blue-600" />العملاء</h1>
        <EmptyState icon="users" title="إدارة العملاء" description="استخدم قسم العملاء الرئيسي من القائمة الجانبية" />
      </div>
    </HRBLayout>
  );
}
