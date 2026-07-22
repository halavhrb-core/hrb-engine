import { TrendingUp, Truck, Package, DollarSign } from 'lucide-react'

const kpis = [
  { label: 'إجمالي الإيرادات', value: '2.4M ر.س', change: '+12%', up: true, icon: DollarSign },
  { label: 'الشحنات المكتملة', value: '1,245', change: '+8%', up: true, icon: Package },
  { label: 'معدل التسليم بالوقت', value: '94.2%', change: '+2.1%', up: true, icon: TrendingUp },
  { label: 'تكلفة/كم', value: '3.2 ر.س', change: '-5%', up: false, icon: Truck },
]

const topDrivers = [
  { name: 'محمد العتيبي', trips: 45, rating: 4.9, onTime: '98%' },
  { name: 'أحمد الشمري', trips: 42, rating: 4.8, onTime: '96%' },
  { name: 'خالد الدوسري', trips: 38, rating: 4.7, onTime: '95%' },
]

const topCustomers = [
  { name: 'شركة المراعي', shipments: 120, revenue: '450K ر.س' },
  { name: 'أسواق التميمي', shipments: 85, revenue: '320K ر.س' },
  { name: 'شركة نادك', shipments: 65, revenue: '280K ر.س' },
]

const insights = [
  { label: 'بضائع راكدة', value: '23 صنف', severity: 'warning' },
  { label: 'مخزون منخفض', value: '12 صنف', severity: 'danger' },
  { label: 'أكثر المواقع نشاطاً', value: 'مستودع السلي', severity: 'success' },
  { label: 'أكثر المواقع استهلاكاً', value: 'مصنع الدمام', severity: 'warning' },
]

export default function AnalyticsDashboard() {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>التحليلات الذكية</h2>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="card p-4">
            <div className="flex items-center justify-between mb-2">
              <k.icon className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
              <span className="text-xs font-semibold" style={{ color: k.up ? 'var(--color-success)' : 'var(--color-danger)' }}>
                {k.change}
              </span>
            </div>
            <p className="text-xl font-bold" style={{ color: 'var(--color-text)' }}>{k.value}</p>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{k.label}</p>
          </div>
        ))}
      </div>

      {/* Insights */}
      <div className="card p-4">
        <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-text)' }}>رؤى تشغيلية</h3>
        <div className="grid grid-cols-2 gap-3">
          {insights.map((i) => (
            <div key={i.label} className="p-3 rounded-xl" style={{ background: 'var(--color-surface-alt)' }}>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{i.label}</p>
              <p className="text-sm font-bold mt-1" style={{ color: i.severity === 'danger' ? 'var(--color-danger)' : i.severity === 'warning' ? 'var(--color-warning)' : 'var(--color-success)' }}>{i.value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Drivers */}
        <div className="card">
          <div className="p-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
            <h3 className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>أفضل السائقين</h3>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
            {topDrivers.map((d, i) => (
              <div key={d.name} className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold" style={{ background: 'rgba(30,64,175,0.08)', color: 'var(--color-primary)' }}>{i + 1}</span>
                  <div>
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{d.name}</p>
                    <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{d.trips} رحلة</p>
                  </div>
                </div>
                <span className="badge-success">{d.onTime}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Top Customers */}
        <div className="card">
          <div className="p-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
            <h3 className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>أفضل العملاء</h3>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
            {topCustomers.map((c, i) => (
              <div key={c.name} className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold" style={{ background: 'rgba(5,150,105,0.08)', color: 'var(--color-success)' }}>{i + 1}</span>
                  <div>
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{c.name}</p>
                    <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{c.shipments} شحنة</p>
                  </div>
                </div>
                <span className="text-sm font-bold" style={{ color: 'var(--color-success)' }}>{c.revenue}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
