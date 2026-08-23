import { useCallback, useEffect, useRef } from "react";
import { MapPin } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { MapView } from "@/components/Map";

const RIYADH_REFERENCE = { lat: 24.7136, lng: 46.6753 } as const;

export default function Tracking() {
  const referenceMarker = useRef<google.maps.Marker | null>(null);

  const handleMapReady = useCallback((map: google.maps.Map) => {
    referenceMarker.current?.setMap(null);
    referenceMarker.current = new window.google.maps.Marker({
      map,
      position: RIYADH_REFERENCE,
      title: "مركز الرياض — مرجع الخريطة",
    });
  }, []);

  useEffect(() => {
    return () => {
      referenceMarker.current?.setMap(null);
      referenceMarker.current = null;
    };
  }, []);

  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <MapPin className="w-6 h-6 text-blue-600" />
        التتبع المباشر
      </h1>
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700">
        تعرض الخريطة علامة مرجعية لمركز الرياض. لا تُعرض أي مركبة قبل وصول إحداثيات GPS موثقة ومقيدة بالمستأجر.
      </div>
      <MapView
        className="min-h-[420px]"
        initialCenter={RIYADH_REFERENCE}
        initialZoom={11}
        onMapReady={handleMapReady}
      />
      <EmptyState
        icon="location"
        title="لا توجد مركبات متصلة"
        description="أضف أجهزة GPS للمركبات لبدء التتبع المباشر على الخريطة"
      />
    </div>
  );
}
