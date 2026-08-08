import { MapPin, Navigation, ShieldCheck } from "lucide-react";
import { MapView } from "@/components/Map";
import { EmptyState } from "@/components/EmptyState";

export default function Tracking() {
  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <MapPin className="h-6 w-6 text-blue-600" />
            التتبع المباشر
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Google Maps داخل HRB — دون طلب موقع المستخدم تلقائيًا</p>
        </div>
        <div className="hidden items-center gap-1 rounded-full border px-3 py-1 text-xs text-muted-foreground sm:flex">
          <ShieldCheck className="h-4 w-4" /> خصوصية الموقع مفعلة
        </div>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
        الخريطة الأساسية تعمل عند وجود مفتاح Google Maps في Build. ظهور المركبات والحركة الحية يعتمد على وصول بيانات GPS المعتمدة للمركبات.
      </div>

      <MapView className="h-[56vh] min-h-[360px] w-full" initialCenter={{ lat: 24.7136, lng: 46.6753 }} initialZoom={11} />

      <div className="rounded-xl border bg-card p-3">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Navigation className="h-4 w-4 text-blue-600" /> المركبات الحية
        </div>
        <EmptyState
          icon="location"
          title="لا توجد مركبات متصلة حاليًا"
          description="الخريطة جاهزة؛ ستظهر المركبات هنا عند وصول GPS معتمد ومسموح به للمؤسسة."
        />
      </div>
    </div>
  );
}
