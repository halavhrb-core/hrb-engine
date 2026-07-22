import { Factory, TreePine, Warehouse, Store, GitBranch } from 'lucide-react'
import LiveMap from '../../components/LiveMap'
import type { MapGeofence } from '../../components/LiveMap'

const locationTypes = [
  { label: 'المصانع', count: 3, icon: Factory, color: '#1E40AF' },
  { label: 'المزارع', count: 5, icon: TreePine, color: '#059669' },
  { label: 'المستودعات', count: 8, icon: Warehouse, color: '#D97706' },
  { label: 'الفروع', count: 4, icon: GitBranch, color: '#7C3AED' },
  { label: 'المتاجر', count: 12, icon: Store, color: '#DC2626' },
]

const geofences: MapGeofence[] = [
  { id: '1', name: 'مستودع السلي الرئيسي', lat: 24.62, lng: 46.75, radius: 500, type: 'warehouse' },
  { id: '2', name: 'مصنع الدمام', lat: 26.43, lng: 50.10, radius: 800, type: 'warehouse' },
  { id: '3', name: 'مزرعة القصيم', lat: 26.33, lng: 43.97, radius: 1000, type: 'checkpoint' },
  { id: '4', name: 'فرع جدة', lat: 21.54, lng: 39.17, radius: 300, type: 'client' },
  { id: '5', name: 'متجر الرياض مول', lat: 24.69, lng: 46.67, radius: 200, type: 'client' },
]

const locations = [
  { id: 1, name: 'مستودع السلي الرئيسي', type: 'مستودع', status: 'نشط', capacity: '85%' },
  { id: 2, name: 'مصنع الدمام', type: 'مصنع', status: 'نشط', capacity: '72%' },
  { id: 3, name: 'مزرعة القصيم', type: 'مزرعة', status: 'نشط', capacity: '60%' },
  { id: 4, name: 'فرع جدة', type: 'فرع', status: 'نشط', capacity: '45%' },
  { id: 5, name: 'متجر الرياض مول', type: 'متجر', status: 'نشط', capacity: '90%' },
]

export default function LocationsDashboard() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {locationTypes.map((t) => (
          <div key={t.label} className="card p-4 flex flex-col items-center gap-2">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: t.color + '15', color: t.color }}>
              <t.icon className="w-5 h-5" />
            </div>
            <span className="text-2xl font-bold" style={{ color: 'var(--color-text)' }}>{t.count}</span>
            <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{t.label}</span>
          </div>
        ))}
      </div>

      <div className="card overflow-hidden" style={{ height: '300px' }}>
        <LiveMap geofences={geofences} center={[24.7, 46.7]} zoom={6} />
      </div>

      <div className="card">
        <div className="p-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
          <h3 className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>جميع المواقع</h3>
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
          {locations.map((loc) => (
            <div key={loc.id} className="p-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{loc.name}</p>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{loc.type}</p>
              </div>
              <div className="text-left">
                <span className="badge-success">{loc.status}</span>
                <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>الطاقة: {loc.capacity}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
