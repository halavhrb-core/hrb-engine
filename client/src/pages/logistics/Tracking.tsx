import { useState } from 'react'
import { MapPin, Truck, Signal, Clock } from 'lucide-react'
import LiveMap, { type MapVehicle, type MapGeofence } from '../../components/LiveMap'

const sampleVehicles: MapVehicle[] = [
  {
    id: 'v1', plate: 'أ ب ج 1234', driver: 'أحمد محمد', status: 'moving',
    lat: 24.7136, lng: 46.6753, speed: 85, shipment: 'SH-A1B2C3', lastUpdate: 'منذ 2 دقيقة',
    origin: { lat: 24.62, lng: 46.75, name: 'مستودع السلي' },
    destination: { lat: 21.4858, lng: 39.1925, name: 'جدة' },
  },
  {
    id: 'v2', plate: 'د هـ و 5678', driver: 'خالد عبدالله', status: 'idle',
    lat: 26.4207, lng: 50.0888, speed: 0, shipment: 'SH-D4E5F6', lastUpdate: 'منذ 5 دقائق',
    origin: { lat: 26.4207, lng: 50.0888, name: 'الدمام' },
    destination: { lat: 24.7136, lng: 46.6753, name: 'الرياض' },
  },
  {
    id: 'v3', plate: 'ز ح ط 9012', driver: 'سعد العتيبي', status: 'moving',
    lat: 23.5, lng: 44.5, speed: 110, shipment: 'SH-G7H8I9', lastUpdate: 'منذ 1 دقيقة',
    origin: { lat: 24.7136, lng: 46.6753, name: 'الرياض' },
    destination: { lat: 18.2164, lng: 42.5053, name: 'أبها' },
  },
  {
    id: 'v4', plate: 'ي ك ل 3456', driver: 'فهد الشمري', status: 'stopped',
    lat: 21.4858, lng: 39.1925, speed: 0, lastUpdate: 'منذ 30 دقيقة',
    origin: { lat: 21.4858, lng: 39.1925, name: 'جدة' },
    destination: { lat: 24.4672, lng: 39.6024, name: 'المدينة' },
  },
  {
    id: 'v5', plate: 'م ن س 7890', driver: 'عبدالرحمن', status: 'offline',
    lat: 24.65, lng: 46.71, speed: 0, lastUpdate: 'منذ 3 ساعات',
  },
]

const sampleGeofences: MapGeofence[] = [
  { id: 'gf1', name: 'مستودع السلي', lat: 24.62, lng: 46.75, radius: 500, type: 'warehouse' },
  { id: 'gf2', name: 'ميناء جدة', lat: 21.4858, lng: 39.1925, radius: 1000, type: 'warehouse' },
  { id: 'gf3', name: 'نقطة تفتيش الدمام', lat: 26.4207, lng: 50.0888, radius: 300, type: 'checkpoint' },
]

export default function Tracking() {
  const [selected, setSelected] = useState<MapVehicle | null>(null)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MapPin className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold text-gray-800">التتبع المباشر</h2>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500"></span>في الطريق</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500"></span>متوقف مؤقتاً</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500"></span>متوقف</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500"></span>غير متصل</span>
        </div>
      </div>

      <LiveMap
        vehicles={sampleVehicles}
        geofences={sampleGeofences}
        showRoutes={true}
        onVehicleClick={setSelected}
        className="h-[350px] lg:h-[500px]"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {sampleVehicles.map((v) => (
          <div
            key={v.id}
            onClick={() => setSelected(v)}
            className={`bg-white rounded-xl border p-3 cursor-pointer transition-all hover:shadow-md ${selected?.id === v.id ? 'border-blue-500 ring-1 ring-blue-200' : 'border-gray-100'}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-sm text-gray-800">{v.plate}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${
                v.status === 'moving' ? 'bg-green-100 text-green-700' :
                v.status === 'idle' ? 'bg-yellow-100 text-yellow-700' :
                v.status === 'stopped' ? 'bg-red-100 text-red-700' :
                'bg-gray-100 text-gray-700'
              }`}>
                {v.status === 'moving' ? 'في الطريق' : v.status === 'idle' ? 'متوقف مؤقتاً' : v.status === 'stopped' ? 'متوقف' : 'غير متصل'}
              </span>
            </div>
            <div className="text-xs text-gray-500 space-y-1">
              <div className="flex items-center gap-1"><Truck className="w-3 h-3" />{v.driver}</div>
              {v.speed !== undefined && <div className="flex items-center gap-1"><Signal className="w-3 h-3" />{v.speed} كم/س</div>}
              <div className="flex items-center gap-1"><Clock className="w-3 h-3" />{v.lastUpdate}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
