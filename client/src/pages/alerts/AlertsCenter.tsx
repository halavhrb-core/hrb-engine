import { CheckCircle, Filter, MapPin, Fuel, DoorOpen, Package, Zap, Thermometer } from 'lucide-react'

const alerts = [
  { id: 1, time: '14:32', title: 'خروج من النطاق الجغرافي', message: 'شاحنة SH-045 خرجت من المسار المحدد بـ 2.3 كم', severity: 'critical', icon: MapPin, read: false },
  { id: 2, time: '14:28', title: 'انخفاض الوقود', message: 'شاحنة SH-012 مستوى الوقود 15% — يلزم تعبئة', severity: 'critical', icon: Fuel, read: false },
  { id: 3, time: '14:15', title: 'ارتفاع حرارة المستودع', message: 'مستودع التبريد 3 وصل إلى 8°C (الحد: 5°C)', severity: 'warning', icon: Thermometer, read: false },
  { id: 4, time: '13:55', title: 'تأخر تسليم', message: 'شحنة #1845 متأخرة 45 دقيقة عن الموعد المحدد', severity: 'warning', icon: Package, read: true },
  { id: 5, time: '13:40', title: 'فتح باب مستودع', message: 'باب مستودع السلي الخلفي مفتوح منذ 20 دقيقة', severity: 'warning', icon: DoorOpen, read: true },
  { id: 6, time: '13:20', title: 'انقطاع كهرباء', message: 'انقطاع التيار عن مصنع الدمام — المولد الاحتياطي يعمل', severity: 'critical', icon: Zap, read: true },
  { id: 7, time: '12:00', title: 'نفاد مخزون', message: 'فلتر هواء CAT C15 وصل الحد الأدنى (15 من 20)', severity: 'info', icon: Package, read: true },
  { id: 8, time: '11:30', title: 'تسليم ناجح', message: 'شحنة #1892 تم تسليمها بنجاح لمستودع الدمام', severity: 'success', icon: CheckCircle, read: true },
]

const severityConfig: Record<string, { bg: string; color: string; label: string }> = {
  critical: { bg: 'var(--color-danger-light)', color: 'var(--color-danger)', label: 'حرج' },
  warning: { bg: 'var(--color-warning-light)', color: 'var(--color-warning)', label: 'تحذير' },
  info: { bg: 'rgba(30,64,175,0.08)', color: 'var(--color-primary)', label: 'معلومة' },
  success: { bg: 'var(--color-success-light)', color: 'var(--color-success)', label: 'نجاح' },
}

export default function AlertsCenter() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>مركز التنبيهات</h2>
          <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white" style={{ background: 'var(--color-danger)' }}>
            {alerts.filter(a => !a.read).length}
          </span>
        </div>
        <button className="p-2 rounded-xl border" style={{ borderColor: 'var(--color-border)' }}>
          <Filter className="w-4 h-4" style={{ color: 'var(--color-text-secondary)' }} />
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-4 gap-2">
        {['critical', 'warning', 'info', 'success'].map((s) => {
          const cfg = severityConfig[s]
          const count = alerts.filter(a => a.severity === s).length
          return (
            <div key={s} className="p-3 rounded-xl text-center" style={{ background: cfg.bg }}>
              <p className="text-lg font-bold" style={{ color: cfg.color }}>{count}</p>
              <p className="text-[10px]" style={{ color: cfg.color }}>{cfg.label}</p>
            </div>
          )
        })}
      </div>

      {/* Alerts List */}
      <div className="space-y-2">
        {alerts.map((a) => {
          const cfg = severityConfig[a.severity]
          const Icon = a.icon
          return (
            <div key={a.id} className="card p-4" style={{ borderRight: !a.read ? `3px solid ${cfg.color}` : undefined }}>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: cfg.bg }}>
                  <Icon className="w-4 h-4" style={{ color: cfg.color }} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{a.title}</p>
                    <span className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>{a.time}</span>
                  </div>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>{a.message}</p>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
