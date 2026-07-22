import { Truck, Users, Package, Warehouse, Factory, AlertTriangle, CheckCircle } from 'lucide-react'

const assets = [
  { label: 'المركبات', total: 45, active: 38, idle: 5, alert: 2, icon: Truck },
  { label: 'السائقون', total: 52, active: 42, idle: 8, alert: 2, icon: Users },
  { label: 'الشحنات', total: 28, active: 22, idle: 4, alert: 2, icon: Package },
  { label: 'المستودعات', total: 8, active: 7, idle: 0, alert: 1, icon: Warehouse },
  { label: 'المصانع', total: 3, active: 3, idle: 0, alert: 0, icon: Factory },
]

const liveEvents = [
  { id: 1, time: '14:32', type: 'تنبيه', message: 'شاحنة SH-045 خرجت من النطاق الجغرافي', severity: 'danger' },
  { id: 2, time: '14:28', type: 'معلومة', message: 'شحنة #1892 وصلت مستودع الدمام', severity: 'success' },
  { id: 3, time: '14:15', type: 'تحذير', message: 'حرارة مستودع التبريد 3 ارتفعت إلى 8°C', severity: 'warning' },
  { id: 4, time: '14:10', type: 'معلومة', message: 'سائق أحمد بدأ رحلة #TR-456', severity: 'success' },
  { id: 5, time: '13:55', type: 'تنبيه', message: 'انخفاض وقود شاحنة SH-012 إلى 15%', severity: 'danger' },
]

export default function MonitoringCenter() {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>غرفة المراقبة</h2>
      
      {/* Asset Status Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {assets.map((a) => (
          <div key={a.label} className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <a.icon className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
              <span className="text-xs font-semibold" style={{ color: 'var(--color-text)' }}>{a.label}</span>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--color-success)' }}>نشط</span>
                <span className="font-bold">{a.active}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--color-text-secondary)' }}>خامل</span>
                <span className="font-bold">{a.idle}</span>
              </div>
              {a.alert > 0 && (
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'var(--color-danger)' }}>تنبيه</span>
                  <span className="font-bold" style={{ color: 'var(--color-danger)' }}>{a.alert}</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Live Events */}
      <div className="card">
        <div className="p-4 border-b flex items-center gap-2" style={{ borderColor: 'var(--color-border)' }}>
          <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--color-danger)' }}></div>
          <h3 className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>أحداث لحظية</h3>
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
          {liveEvents.map((e) => (
            <div key={e.id} className="p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ 
                background: e.severity === 'danger' ? 'var(--color-danger-light)' : e.severity === 'warning' ? 'var(--color-warning-light)' : 'var(--color-success-light)'
              }}>
                {e.severity === 'danger' ? <AlertTriangle className="w-4 h-4" style={{ color: 'var(--color-danger)' }} /> :
                 e.severity === 'warning' ? <AlertTriangle className="w-4 h-4" style={{ color: 'var(--color-warning)' }} /> :
                 <CheckCircle className="w-4 h-4" style={{ color: 'var(--color-success)' }} />}
              </div>
              <div className="flex-1">
                <p className="text-sm" style={{ color: 'var(--color-text)' }}>{e.message}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>{e.time}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
