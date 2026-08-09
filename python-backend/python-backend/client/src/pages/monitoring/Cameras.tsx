import { Camera } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function Cameras() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Camera className="w-6 h-6 text-blue-600" />الكاميرات</h1>
      <EmptyState icon="alert" title="لا توجد كاميرات متصلة" description="سيتم عرض بث الكاميرات عند ربط أجهزة المراقبة" />
    </div>
  );
}
