import { MapPin } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import HRBLayout from '@/components/HRBLayout';
export default function LogisticsTrips() {
  return (
    <HRBLayout>
      <div className="p-4 md:p-6 space-y-4" dir="rtl">
        <h1 className="text-2xl font-bold flex items-center gap-2"><MapPin className="w-6 h-6 text-blue-600" />الرحلات</h1>
        <EmptyState icon="location" title="إدارة الرحلات" description="استخدم قسم الرحلات الرئيسي من القائمة الجانبية" />
      </div>
    </HRBLayout>
  );
}
