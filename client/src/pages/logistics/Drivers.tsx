import { UserCircle, Plus, Phone, Star } from 'lucide-react'

const drivers = [
  { id: 'D-001', name: 'أحمد محمد العتيبي', phone: '05XXXXXXXX', license: 'نقل ثقيل', status: 'في مهمة', rating: 4.8, trips: 156 },
  { id: 'D-002', name: 'خالد عبدالله الشمري', phone: '05XXXXXXXX', license: 'نقل ثقيل', status: 'متاح', rating: 4.6, trips: 98 },
  { id: 'D-003', name: 'فهد سعود القحطاني', phone: '05XXXXXXXX', license: 'نقل ثقيل', status: 'في مهمة', rating: 4.9, trips: 210 },
  { id: 'D-004', name: 'عمر يوسف الدوسري', phone: '05XXXXXXXX', license: 'نقل متوسط', status: 'إجازة', rating: 4.5, trips: 67 },
]

const statusColors: Record<string, string> = {
  'في مهمة': 'bg-primary/20 text-primary-light',
  'متاح': 'bg-success/20 text-success',
  'إجازة': 'bg-warning/20 text-warning',
}

export default function Drivers() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">إدارة السائقين</h2>
          <p className="text-text-muted text-sm mt-1">4 سائقين مسجلين</p>
        </div>
        <button className="flex items-center gap-2 bg-primary hover:bg-primary-light text-white rounded-lg py-2.5 px-4 text-sm font-medium transition-colors">
          <Plus size={16} />
          إضافة سائق
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {drivers.map((d) => (
          <div key={d.id} className="bg-surface-light rounded-xl p-4 border border-border hover:border-primary/30 transition-colors">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <UserCircle size={28} className="text-primary-light" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white truncate">{d.name}</h3>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full shrink-0 ${statusColors[d.status]}`}>
                    {d.status}
                  </span>
                </div>
                <p className="text-xs text-text-muted mt-1">{d.license} • {d.id}</p>
                <div className="flex items-center gap-4 mt-2">
                  <span className="flex items-center gap-1 text-xs text-text-muted">
                    <Phone size={12} /> {d.phone}
                  </span>
                  <span className="flex items-center gap-1 text-xs text-warning">
                    <Star size={12} fill="currentColor" /> {d.rating}
                  </span>
                  <span className="text-xs text-text-muted">{d.trips} رحلة</span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
