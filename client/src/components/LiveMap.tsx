import { useRef, useCallback, useEffect } from 'react';
import { MapView } from './Map';
import { attachMapPin } from './mapPin';

export interface MapVehicle {
  id: string;
  lat: number;
  lng: number;
  label?: string;
  status?: string;
  driver?: string;
  speed?: number;
  lastUpdate?: string;
  plate?: string;
  shipment?: string;
  origin?: any;
  destination?: any;
  eta?: string;
  [key: string]: any;
}

export interface MapGeofence {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radius?: number;
  type?: string;
  [key: string]: any;
}

export default function LiveMap({
  markers = [],
  height = '400px',
  vehicles = [],
  geofences = [],
  showRoutes,
  onVehicleClick,
  className,
  center,
  zoom,
}: {
  markers?: any[];
  height?: string;
  vehicles?: MapVehicle[];
  geofences?: MapGeofence[];
  showRoutes?: boolean;
  onVehicleClick?: (v: MapVehicle) => void;
  className?: string;
  center?: number[];
  zoom?: number;
}) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<Array<() => void>>([]);
  const circlesRef = useRef<google.maps.Circle[]>([]);

  const defaultCenter = { lat: center?.[0] ?? 24.7136, lng: center?.[1] ?? 46.6753 };

  const clearMarkers = useCallback(() => {
    markersRef.current.forEach(remove => remove());
    markersRef.current = [];
    circlesRef.current.forEach(c => c.setMap(null));
    circlesRef.current = [];
  }, []);

  const renderMarkers = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    clearMarkers();

    vehicles.forEach(v => {
      const statusColor = v.status === 'active' ? '#22c55e' : v.status === 'idle' ? '#eab308' : '#6b7280';
      markersRef.current.push(attachMapPin(
        map, { lat: v.lat, lng: v.lng }, v.driver || v.plate || v.id,
        v.plate || v.label || v.id, statusColor,
        onVehicleClick ? () => onVehicleClick(v) : undefined,
      ));
    });

    geofences.forEach(g => {
      if (!g.lat || !g.lng) return;
      const circle = new google.maps.Circle({
        map,
        center: { lat: g.lat, lng: g.lng },
        radius: g.radius || 500,
        fillColor: '#3b82f6',
        fillOpacity: 0.1,
        strokeColor: '#3b82f6',
        strokeOpacity: 0.5,
        strokeWeight: 1,
      });
      circlesRef.current.push(circle);
    });
  }, [vehicles, geofences, onVehicleClick, clearMarkers]);

  useEffect(() => {
    renderMarkers();
    return clearMarkers;
  }, [renderMarkers, clearMarkers]);

  const handleMapReady = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
    renderMarkers();
  }, [renderMarkers]);

  return (
    <div className={className} style={{ height }}>
      <MapView
        className="h-full"
        initialCenter={defaultCenter}
        initialZoom={zoom || 11}
        onMapReady={handleMapReady}
      />
    </div>
  );
}

export function LiveMapMini({ count = 0 }: { count?: number }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 overflow-hidden" style={{ height: '200px' }}>
      <MapView
        initialCenter={{ lat: 24.7136, lng: 46.6753 }}
        initialZoom={10}
        onMapReady={() => {}}
      />
    </div>
  );
}
