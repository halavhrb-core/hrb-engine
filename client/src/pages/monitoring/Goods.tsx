import { Package, QrCode, MapPin } from 'lucide-react'

const goods = [
  { id: 1, name: 'شحنة مواد غذائية #BG-1001', barcode: '6281234500001', weight: '12,500 كجم', volume: '45 م³', type: 'مبرد', production: '2026-06-15', expiry: '2026-09-15', location: 'شاحنة SH-003 - طريق الرياض', status: 'في النقل', temp: '-2°C' },
  { id: 2, name: 'قطع غيار صناعية #BG-1002', barcode: '6281234500002', weight: '3,200 كجم', volume: '12 م³', type: 'عادي', production: '2026-05-01', expiry: '-', location: 'مستودع السلي - رف A3', status: 'مخزن', temp: '25°C' },
  { id: 3, name: 'مواد بناء #BG-1003', barcode: '6281234500003', weight: '28,000 كجم', volume: '60 م³', type: 'ثقيل', production: '-', expiry: '-', location: 'مصنع الدمام - منطقة التحميل', status: 'جاهز للشحن', temp: '-' },
  { id: 4, name: 'أدوية بيطرية #BG-1004', barcode: '6281234500004', weight: '800 كجم', volume: '4 م³', type: 'مبرد', production: '2026-07-01', expiry: '2027-01-01', location: 'مستودع التبريد - خلية 7', status: 'مخزن', temp: '4°C' },
]

export default function Goods() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>إدارة البضائع</h2>
        <button className="btn-primary text-sm">+ تسجيل بضاعة</button>
      </div>
      <div className="space-y-3">
        {goods.map((g) => (
          <div key={g.id} className="card p-4">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(30,64,175,0.08)' }}>
                  <Package className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                </div>
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{g.name}</p>
                  <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    <QrCode className="w-3 h-3" /> {g.barcode}
                  </div>
                </div>
              </div>
              <span className={g.status === 'في النقل' ? 'badge-warning' : g.status === 'مخزن' ? 'badge-success' : 'badge-warning'}>{g.status}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-xs font-bold" style={{ color: 'var(--color-text)' }}>{g.weight}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>الوزن</p>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-xs font-bold" style={{ color: 'var(--color-text)' }}>{g.volume}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>الحجم</p>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-xs font-bold" style={{ color: 'var(--color-text)' }}>{g.type}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>النوع</p>
              </div>
              {g.temp !== '-' && (
                <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                  <p className="text-xs font-bold" style={{ color: 'var(--color-text)' }}>{g.temp}</p>
                  <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>الحرارة</p>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 mt-3 pt-3 border-t text-xs" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-secondary)' }}>
              <MapPin className="w-3 h-3" /> {g.location}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
