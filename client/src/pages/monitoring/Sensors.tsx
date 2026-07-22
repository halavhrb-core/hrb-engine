import { Cpu, Thermometer, Droplets, Fuel, Gauge, DoorOpen, Weight, Radio, Zap, Battery } from 'lucide-react'

const sensors = [
  { id: 1, name: 'GPS - شاحنة SH-001', type: 'GPS', value: '24.6234, 46.7521', status: 'نشط', battery: 95, lastUpdate: 'الآن' },
  { id: 2, name: 'حرارة - مستودع تبريد 1', type: 'Temperature', value: '-18°C', status: 'نشط', battery: 88, lastUpdate: '30 ثانية' },
  { id: 3, name: 'رطوبة - مستودع 3', type: 'Humidity', value: '45%', status: 'نشط', battery: 72, lastUpdate: '1 دقيقة' },
  { id: 4, name: 'وقود - شاحنة SH-012', type: 'Fuel', value: '15%', status: 'تنبيه', battery: 90, lastUpdate: 'الآن' },
  { id: 5, name: 'باب - مستودع السلي', type: 'Door', value: 'مغلق', status: 'نشط', battery: 65, lastUpdate: '5 دقائق' },
  { id: 6, name: 'وزن - رصيف 2', type: 'Weight', value: '12,500 كجم', status: 'نشط', battery: 100, lastUpdate: 'الآن' },
  { id: 7, name: 'RFID - بوابة المستودع', type: 'RFID', value: '342 قراءة/يوم', status: 'نشط', battery: 100, lastUpdate: 'الآن' },
  { id: 8, name: 'كهرباء - مولد احتياطي', type: 'Power', value: '220V / نشط', status: 'نشط', battery: 100, lastUpdate: '2 دقيقة' },
]

const typeIcons: Record<string, any> = {
  GPS: Gauge, Temperature: Thermometer, Humidity: Droplets, Fuel: Fuel,
  Door: DoorOpen, Weight: Weight, RFID: Radio, Power: Zap,
}

export default function Sensors() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>الحساسات IoT</h2>
        <span className="text-xs px-3 py-1 rounded-full" style={{ background: 'var(--color-success-light)', color: 'var(--color-success)' }}>{sensors.filter(s => s.status === 'نشط').length} نشط</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {sensors.map((s) => {
          const Icon = typeIcons[s.type] || Cpu
          const isAlert = s.status === 'تنبيه'
          return (
            <div key={s.id} className="card p-4">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: isAlert ? 'var(--color-danger-light)' : 'rgba(30,64,175,0.08)' }}>
                    <Icon className="w-4 h-4" style={{ color: isAlert ? 'var(--color-danger)' : 'var(--color-primary)' }} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--color-text)' }}>{s.name}</p>
                    <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>{s.type}</p>
                  </div>
                </div>
                <span className={isAlert ? 'badge-danger' : 'badge-success'}>{s.status}</span>
              </div>
              <div className="flex items-center justify-between mt-3 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-sm font-bold" style={{ color: isAlert ? 'var(--color-danger)' : 'var(--color-text)' }}>{s.value}</span>
                <div className="flex items-center gap-2 text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>
                  <Battery className="w-3 h-3" /> {s.battery}%
                  <span>• {s.lastUpdate}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
