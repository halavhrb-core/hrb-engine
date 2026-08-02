import { Activity } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function MonitoringCenter() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Activity className="w-6 h-6 text-blue-600" />مركز المراقبة</h1>
      <EmptyState icon="alert" title="لا توجد أجهزة متصلة" description="سيتم تفعيل المراقبة عند ربط أجهزة IoT وGPS" />
    </div>
  );
}
