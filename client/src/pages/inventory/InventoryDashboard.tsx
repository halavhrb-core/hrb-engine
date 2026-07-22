import { Boxes, Package, TrendingUp, AlertTriangle } from 'lucide-react'

const stats = [
  { label: 'إجمالي الأصناف', value: '2,450', icon: Package, color: '#1E40AF' },
  { label: 'المتاح', value: '1,890', icon: TrendingUp, color: '#059669' },
  { label: 'المحجوز', value: '320', icon: Boxes, color: '#D97706' },
  { label: 'منخفض المخزون', value: '45', icon: AlertTriangle, color: '#DC2626' },
]

const recentMovements = [
  { id: 1, item: 'إطارات 315/80R22.5', type: 'صرف', qty: 4, date: '2026-07-21', location: 'مستودع السلي' },
  { id: 2, item: 'زيت محرك 15W-40', type: 'استلام', qty: 200, date: '2026-07-21', location: 'مستودع الدمام' },
  { id: 3, item: 'فلتر هواء CAT', type: 'تحويل', qty: 10, date: '2026-07-20', location: 'مستودع جدة' },
  { id: 4, item: 'بطارية 12V 200AH', type: 'مرتجع', qty: 2, date: '2026-07-20', location: 'مستودع السلي' },
]

export default function InventoryDashboard() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="card p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: s.color + '15', color: s.color }}>
                <s.icon className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl font-bold" style={{ color: 'var(--color-text)' }}>{s.value}</p>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{s.label}</p>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="p-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
          <h3 className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>آخر الحركات</h3>
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
          {recentMovements.map((m) => (
            <div key={m.id} className="p-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{m.item}</p>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{m.location} • {m.date}</p>
              </div>
              <div className="text-left">
                <span className={m.type === 'استلام' ? 'badge-success' : m.type === 'صرف' ? 'badge-danger' : 'badge-warning'}>
                  {m.type} ({m.qty})
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
