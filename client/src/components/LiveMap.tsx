import { useCallback, useEffect, useRef } from "react";
import { MapView } from "./Map";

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
  origin?: unknown;
  destination?: unknown;
  eta?: string;
  [key: string]: unknown;
}

export interface MapGeofence {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radius?: number;
  type?: string;
  [key: string]: unknown;
}

export default function LiveMap({
  height = "400px",
  vehicles = [],
  geofences = [],
  onVehicleClick,
  className,
  center,
  zoom,
}: {
  markers?: unknown[];
  height?: string;
  vehicles?: MapVehicle[];
  geofences?: MapGeofence[];
  showRoutes?: boolean;
  onVehicleClick?: (vehicle: MapVehicle) => void;
  className?: string;
  center?: number[];
  zoom?: number;
}) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<google.maps.Marker[]>([]);
  const circlesRef = useRef<google.maps.Circle[]>([]);
  const defaultCenter = { lat: center?.[0] ?? 24.7136, lng: center?.[1] ?? 46.6753 };

  const clearOverlays = useCallback(() => {
    markersRef.current.forEach(marker => marker.setMap(null));
    markersRef.current = [];
    circlesRef.current.forEach(circle => circle.setMap(null));
    circlesRef.current = [];
  }, []);

  const renderOverlays = useCallback(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;
    clearOverlays();

    for (const vehicle of vehicles) {
      if (!Number.isFinite(vehicle.lat) || !Number.isFinite(vehicle.lng)) continue;
      const title = String(vehicle.driver || vehicle.plate || vehicle.label || vehicle.id).slice(0, 80);
      const marker = new window.google.maps.Marker({
        map,
        position: { lat: vehicle.lat, lng: vehicle.lng },
        title,
        label: {
          text: String(vehicle.plate || vehicle.label || vehicle.id).slice(0, 12),
          color: "#ffffff",
          fontSize: "11px",
          fontWeight: "600",
        },
      });
      if (onVehicleClick) marker.addListener("click", () => onVehicleClick(vehicle));
      markersRef.current.push(marker);
    }

    for (const geofence of geofences) {
      if (!Number.isFinite(geofence.lat) || !Number.isFinite(geofence.lng)) continue;
      const circle = new window.google.maps.Circle({
        map,
        center: { lat: geofence.lat, lng: geofence.lng },
        radius: Math.min(Math.max(geofence.radius || 500, 10), 100_000),
        fillColor: "#3b82f6",
        fillOpacity: 0.1,
        strokeColor: "#3b82f6",
        strokeOpacity: 0.5,
        strokeWeight: 1,
      });
      circlesRef.current.push(circle);
    }
  }, [vehicles, geofences, onVehicleClick, clearOverlays]);

  useEffect(() => {
    renderOverlays();
    return clearOverlays;
  }, [renderOverlays, clearOverlays]);

  const handleMapReady = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
    renderOverlays();
  }, [renderOverlays]);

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
    <div className="overflow-hidden rounded-lg border border-border bg-muted/20" style={{ height: "200px" }} aria-label={`خريطة مختصرة، ${count} مركبة`}>
      <MapView className="h-full" initialCenter={{ lat: 24.7136, lng: 46.6753 }} initialZoom={10} />
    </div>
  );
}
