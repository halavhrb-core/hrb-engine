import { Package } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import HRBLayout from '@/components/HRBLayout';
export default function LogisticsShipments() {
  return (
    <HRBLayout>
      <div className="p-4 md:p-6 space-y-4" dir="rtl">
        <h1 className="text-2xl font-bold flex items-center gap-2"><Package className="w-6 h-6 text-blue-600" />الشحنات</h1>
        <EmptyState icon="package" title="إدارة الشحنات" description="استخدم قسم الشحنات الرئيسي من القائمة الجانبية" />
      </div>
    </HRBLayout>
  );
}
