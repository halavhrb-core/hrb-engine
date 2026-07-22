import { Route as RouteIcon, Plus, MapPin } from 'lucide-react'

const trips = [
  { id: 'T-1024', vehicle: 'أ ب ج 1234', driver: 'أحمد محمد', from: 'الرياض - السلي', to: 'جدة', status: 'في الطريق', progress: 65, eta: '4 ساعات' },
  { id: 'T-1023', vehicle: 'د هـ و 5678', driver: 'خالد عبدالله', from: 'الدمام', to: 'الرياض', status: 'تم الوصول', progress: 100, eta: '—' },
  { id: 'T-1022', vehicle: 'ي ك ل 3456', driver: 'فهد سعود', from: 'الرياض', to: 'أبها', status: 'في الطريق', progress: 30, eta: '8 ساعات' },
  { id: 'T-1021', vehicle: 'م ن س 7890', driver: 'عمر يوسف', from: 'المدينة', to: 'الرياض', status: 'قيد الانطلاق', progress: 0, eta: '6 ساعات' },
]

const statusColors: Record<string, string> = {
  'في الطريق': 'bg-primary/20 text-primary-light',
  'تم الوصول': 'bg-success/20 text-success',
  'قيد الانطلاق': 'bg-warning/20 text-warning',
}

export default function Trips() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">إدارة الرحلات</h2>
          <p className="text-text-muted text-sm mt-1">4 رحلات نشطة</p>
        </div>
        <button className="flex items-center gap-2 bg-primary hover:bg-primary-light text-white rounded-lg py-2.5 px-4 text-sm font-medium transition-colors">
          <Plus size={16} />
          رحلة جديدة
        </button>
      </div>

      {/* Trips */}
      <div className="space-y-3">
        {trips.map((trip) => (
          <div key={trip.id} className="bg-surface-light rounded-xl p-4 border border-border">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <RouteIcon size={20} className="text-primary-light" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{trip.id}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${statusColors[trip.status]}`}>
                      {trip.status}
                    </span>
                  </div>
                  <p className="text-xs text-text-muted mt-0.5">{trip.driver} • {trip.vehicle}</p>
                </div>
              </div>
              {trip.eta !== '—' && (
                <span className="text-xs text-text-muted">ETA: {trip.eta}</span>
              )}
            </div>

            {/* Route */}
            <div className="flex items-center gap-2 text-xs mb-3">
              <MapPin size={12} className="text-success shrink-0" />
              <span className="text-text">{trip.from}</span>
              <span className="text-text-muted">→</span>
              <MapPin size={12} className="text-danger shrink-0" />
              <span className="text-text">{trip.to}</span>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-2 bg-surface rounded-full overflow-hidden">
              <div
                className="h-full bg-primary-light rounded-full transition-all duration-500"
                style={{ width: `${trip.progress}%` }}
              />
            </div>
            <p className="text-[10px] text-text-muted mt-1 text-left">{trip.progress}%</p>
          </div>
        ))}
      </div>
    </div>
  )
}
