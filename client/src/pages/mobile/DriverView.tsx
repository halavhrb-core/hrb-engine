import { useEffect, useRef, useState } from 'react';
import { attachMapPin } from '@/components/mapPin';
import { MapView } from '@/components/Map';
import { trpc } from '@/lib/trpc';

/**
 * Driver's active trips.
 *
 * This screen could not show a trip under any circumstances before. Three
 * separate defects stacked:
 *
 * 1. It fetched only `if (localStorage.getItem('hrb_token'))`. Password sign-in
 *    mints a signed session cookie and no bearer token, so the guard was false
 *    and the request was never issued — the screen sat on its empty state
 *    regardless of how many trips existed.
 *
 * 2. It read `data.result.data.slice(0, 5)`. `trips.list` returns
 *    `{ data, total, page, limit }` wrapped in tRPC's `result.data.json`, so the
 *    slice was applied to an object and yielded nothing even had the fetch run.
 *
 * 3. Its DriverTrip interface declared `customerName` and `shipmentRef`, which
 *    the trips table does not have. Its columns are id, vehicleid, driverid,
 *    origin, destination, status, distancekm, fuelcost, startedat, completedat.
 *    Both fields would have rendered as "غير محدد" forever.
 *
 * It now uses the typed tRPC client, which sends the session cookie
 * automatically, and renders the columns that exist. Trips are filtered to the
 * ones actually under way, which is what a driver opening this screen needs.
 */
type TripStatusTone = { label: string; className: string };

// Labels for the status values the schema actually permits. The enum is
// planned | active | in_progress | completed | cancelled; an earlier draft of
// this screen assumed `assigned` and `in_transit`, which the column rejects, so
// every live trip would have fallen through to "unknown" and been filtered out.
const STATUS_TONES: Record<string, TripStatusTone> = {
  planned: { label: 'مخططة', className: 'bg-slate-100 text-slate-700' },
  active: { label: 'نشطة', className: 'bg-blue-100 text-blue-700' },
  in_progress: { label: 'جارية', className: 'bg-blue-100 text-blue-700' },
  completed: { label: 'مكتملة', className: 'bg-green-100 text-green-700' },
  cancelled: { label: 'ملغاة', className: 'bg-red-100 text-red-700' },
};

const ACTIVE_STATUSES = ['planned', 'active', 'in_progress'];

export default function DriverView() {
  const [currentLocation, setCurrentLocation] = useState<{ lat: number; lng: number } | null>(null);

  const [locating, setLocating] = useState(true);
  const removePin = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    let active = true;
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!active) return;
          setCurrentLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setLocating(false);
        },
        () => { if (active) setLocating(false); },
        { timeout: 10_000 },
      );
    } else {
      setLocating(false);
    }
    return () => { active = false; removePin.current?.(); };
  }, []);

  const tripsQuery = trpc.trips.list.useQuery(
    { page: 1, limit: 20 },
    { retry: false, refetchOnWindowFocus: false },
  );

  const trips = (tripsQuery.data?.data ?? []).filter(
    trip => !trip.status || ACTIVE_STATUSES.includes(trip.status),
  );
  const loading = tripsQuery.isLoading;
  const failed = Boolean(tripsQuery.error);

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Header */}
      <header className="bg-primary text-primary-foreground p-4 flex items-center justify-between">
        <h1 className="text-lg font-bold">واجهة السائق</h1>
        <span className="text-xs" role="status">
          {locating ? 'جارٍ تحديد الموقع' : currentLocation ? 'تم تحديد الموقع' : 'تعذّر تحديد موقعك'}
        </span>
      </header>

      {/* Map */}
      <div className="h-[40vh]">
        {locating ? (
          <div className="grid h-full place-items-center text-muted-foreground">جارٍ تحديد الموقع…</div>
        ) : (
          <MapView
            className="h-full"
            initialCenter={currentLocation ?? undefined}
            initialZoom={currentLocation ? 14 : 6}
            onMapReady={(map) => {
              removePin.current?.();
              if (currentLocation) removePin.current = attachMapPin(map, currentLocation, 'موقعي الحالي');
            }}
          />
        )}
      </div>

      {/* Active Trips */}
      <div className="p-4 space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold text-foreground">الرحلات النشطة</h2>
          {!loading && !failed && (
            <span className="text-xs text-muted-foreground">
              {trips.length} من {tripsQuery.data?.total ?? 0}
            </span>
          )}
        </div>

        {loading ? (
          <div className="text-center text-muted-foreground py-8">جاري التحميل...</div>
        ) : failed ? (
          /* A failed query must not be presented as "no trips". The driver needs
             to know the list is unavailable, not that their work is done. */
          <div className="text-center py-8 bg-red-50 text-red-700 rounded-xl">
            <p className="font-medium">تعذّر تحميل الرحلات</p>
            <p className="text-xs mt-1">{tripsQuery.error?.message}</p>
          </div>
        ) : trips.length === 0 ? (
          <div className="text-center text-muted-foreground py-8 bg-muted/30 rounded-xl">
            <p className="text-3xl mb-2">✓</p>
            <p>لا توجد رحلات نشطة حالياً</p>
          </div>
        ) : (
          trips.map(trip => {
            const tone = STATUS_TONES[trip.status ?? ''] ?? {
              label: trip.status ?? 'غير محدد',
              className: 'bg-gray-100 text-gray-700',
            };
            return (
              <div key={trip.id} className="bg-card border border-border rounded-xl p-4">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-sm font-medium">رحلة #{trip.id}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${tone.className}`}>
                    {tone.label}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground space-y-1">
                  <p>من: {trip.origin || 'غير محدد'}</p>
                  <p>إلى: {trip.destination || 'غير محدد'}</p>
                  {trip.distanceKm != null && <p>المسافة: {trip.distanceKm} كم</p>}
                  {trip.startedAt && (
                    <p>البداية: {new Date(trip.startedAt).toLocaleString('ar-SA')}</p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
