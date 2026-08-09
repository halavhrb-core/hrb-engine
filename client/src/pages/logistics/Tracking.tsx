import { MapPin, Loader2 } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function Tracking() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><MapPin className="w-6 h-6 text-blue-600" />التتبع المباشر</h1>
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700">
        يتطلب التتبع المباشر ربط أجهزة GPS بالمركبات. سيتم تفعيل الخريطة عند إضافة مفتاح Google Maps API.
      </div>
      <EmptyState icon="location" title="لا توجد مركبات متصلة" description="أضف أجهزة GPS للمركبات لبدء التتبع المباشر على الخريطة" />
    </div>
  );
}
