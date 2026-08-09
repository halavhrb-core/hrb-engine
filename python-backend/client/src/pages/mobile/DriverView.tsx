import { useState, useEffect } from 'react';
import { MapView } from '@/components/Map';

interface DriverTrip {
  id: number;
  status: string;
  origin: string;
  destination: string;
  customerName: string;
  shipmentRef: string;
}

export default function DriverView() {
  const [trips, setTrips] = useState<DriverTrip[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentLocation, setCurrentLocation] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    // Get driver's current location
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setCurrentLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => setCurrentLocation({ lat: 24.7136, lng: 46.6753 }) // Riyadh fallback
      );
    }
    // Fetch driver's active trips from API
    const token = localStorage.getItem('hrb_token');
    if (token) {
      fetch('/api/trpc/trips.list', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(r => r.json())
        .then(data => {
          if (data?.result?.data) setTrips(data.result.data.slice(0, 5));
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Header */}
      <header className="bg-primary text-primary-foreground p-4 flex items-center justify-between">
        <h1 className="text-lg font-bold">واجهة السائق</h1>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
          <span className="text-xs">متصل</span>
        </div>
      </header>

      {/* Map */}
      <div className="h-[40vh]">
        {currentLocation && (
          <MapView
            initialCenter={currentLocation}
            initialZoom={14}
            onMapReady={(map) => {
              new google.maps.marker.AdvancedMarkerElement({
                map,
                position: currentLocation,
                title: 'موقعي الحالي',
              });
            }}
          />
        )}
      </div>

      {/* Active Trips */}
      <div className="p-4 space-y-3">
        <h2 className="font-semibold text-foreground">الرحلات النشطة</h2>
        {loading ? (
          <div className="text-center text-muted-foreground py-8">جاري التحميل...</div>
        ) : trips.length === 0 ? (
          <div className="text-center text-muted-foreground py-8 bg-muted/30 rounded-xl">
            <p className="text-3xl mb-2">✓</p>
            <p>لا توجد رحلات نشطة حالياً</p>
          </div>
        ) : (
          trips.map(trip => (
            <div key={trip.id} className="bg-card border border-border rounded-xl p-4">
              <div className="flex justify-between items-start mb-2">
                <span className="text-sm font-medium">{trip.shipmentRef || `رحلة #${trip.id}`}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  trip.status === 'in_transit' ? 'bg-blue-100 text-blue-700' :
                  trip.status === 'assigned' ? 'bg-yellow-100 text-yellow-700' :
                  'bg-gray-100 text-gray-700'
                }`}>{trip.status}</span>
              </div>
              <div className="text-xs text-muted-foreground space-y-1">
                <p>📍 من: {trip.origin || 'غير محدد'}</p>
                <p>🏁 إلى: {trip.destination || 'غير محدد'}</p>
                <p>👤 العميل: {trip.customerName || 'غير محدد'}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
