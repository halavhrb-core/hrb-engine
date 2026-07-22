import { useState, Dispatch } from 'react';

export interface MapVehicle { id: string; lat: number; lng: number; label?: string; status?: string; driver?: string; speed?: number; lastUpdate?: string; plate?: string; shipment?: string; origin?: any; destination?: any; eta?: string; [key: string]: any; }
export interface MapGeofence { id: string; name: string; lat: number; lng: number; radius?: number; type?: string; [key: string]: any; }

export default function LiveMap({ markers = [], height = '400px', vehicles = [], geofences = [], showRoutes, onVehicleClick, className, center, zoom }: { markers?: any[]; height?: string; vehicles?: MapVehicle[]; geofences?: MapGeofence[]; showRoutes?: boolean; onVehicleClick?: Dispatch<any>; className?: string; center?: number[]; zoom?: number }) {
  const totalPoints = markers.length + vehicles.length + geofences.length;
  return (
    <div className={`rounded-xl border border-border bg-muted/30 flex items-center justify-center ${className || ''}`} style={{ height }}>
      <div className="text-center text-muted-foreground">
        <div className="text-4xl mb-2">🗺️</div>
        <p className="text-sm">خريطة التتبع الحي</p>
        <p className="text-xs mt-1">{totalPoints} نقطة نشطة</p>
      </div>
    </div>
  );
}

export function LiveMapMini({ count = 0 }: { count?: number }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4 flex items-center gap-3">
      <span className="text-2xl">📍</span>
      <div>
        <p className="text-sm font-medium">خريطة المواقع</p>
        <p className="text-xs text-muted-foreground">{count} موقع نشط</p>
      </div>
    </div>
  );
}
