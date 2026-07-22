import { ArrowDownCircle, ArrowUpCircle, ArrowRightCircle, RotateCcw } from 'lucide-react'

const movements = [
  { id: 1, item: 'إطارات 315/80R22.5', type: 'استلام', qty: 50, from: 'المورد - بريجستون', to: 'مستودع السلي', date: '2026-07-21 14:30', user: 'أحمد' },
  { id: 2, item: 'زيت محرك 15W-40', type: 'صرف', qty: 20, from: 'مستودع السلي', to: 'ورشة الصيانة', date: '2026-07-21 10:15', user: 'خالد' },
  { id: 3, item: 'فلتر هواء CAT', type: 'تحويل', qty: 10, from: 'مستودع الدمام', to: 'مستودع السلي', date: '2026-07-20 16:00', user: 'سعد' },
  { id: 4, item: 'بطارية 12V', type: 'مرتجع', qty: 2, from: 'ورشة الصيانة', to: 'مستودع السلي', date: '2026-07-20 09:30', user: 'محمد' },
]

const typeConfig: Record<string, { icon: any; color: string }> = {
  'استلام': { icon: ArrowDownCircle, color: '#059669' },
  'صرف': { icon: ArrowUpCircle, color: '#DC2626' },
  'تحويل': { icon: ArrowRightCircle, color: '#D97706' },
  'مرتجع': { icon: RotateCcw, color: '#7C3AED' },
}

export default function InventoryMovements() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>حركات المخزون</h2>
        <button className="btn-primary text-sm">+ حركة جديدة</button>
      </div>
      <div className="space-y-3">
        {movements.map((m) => {
          const cfg = typeConfig[m.type]
          const Icon = cfg.icon
          return (
            <div key={m.id} className="card p-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: cfg.color + '15' }}>
                  <Icon className="w-5 h-5" style={{ color: cfg.color }} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{m.item}</p>
                    <span className="text-sm font-bold" style={{ color: cfg.color }}>{m.type} ({m.qty})</span>
                  </div>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>من: {m.from} → إلى: {m.to}</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>{m.date} • {m.user}</p>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
