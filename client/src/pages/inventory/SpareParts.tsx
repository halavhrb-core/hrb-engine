import { Wrench } from 'lucide-react'

const parts = [
  { id: 1, name: 'فلتر زيت Fleetguard LF9009', vehicle: 'شاحنة فولفو FH16', lifespan: '15,000 كم', remaining: '2,300 كم', stock: 8, min: 5, supplier: 'الفطيم', cost: 85 },
  { id: 2, name: 'تيل فرامل أمامي Meritor', vehicle: 'شاحنة مان TGX', lifespan: '80,000 كم', remaining: '12,000 كم', stock: 4, min: 6, supplier: 'الجميح', cost: 450 },
  { id: 3, name: 'سير مروحة Gates', vehicle: 'شاحنة سكانيا R500', lifespan: '50,000 كم', remaining: '500 كم', stock: 2, min: 3, supplier: 'بريجستون', cost: 220 },
  { id: 4, name: 'حساس حرارة المحرك', vehicle: 'جميع الشاحنات', lifespan: '100,000 كم', remaining: '45,000 كم', stock: 12, min: 5, supplier: 'بوش', cost: 150 },
]

export default function SpareParts() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>قطع الغيار</h2>
        <button className="btn-primary text-sm">+ إضافة قطعة</button>
      </div>
      <div className="space-y-3">
        {parts.map((p) => (
          <div key={p.id} className="card p-4">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: p.stock <= p.min ? 'var(--color-danger-light)' : 'rgba(30,64,175,0.08)' }}>
                  <Wrench className="w-5 h-5" style={{ color: p.stock <= p.min ? 'var(--color-danger)' : 'var(--color-primary)' }} />
                </div>
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{p.name}</p>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{p.vehicle}</p>
                </div>
              </div>
              {p.stock <= p.min && <span className="badge-danger">إعادة طلب</span>}
            </div>
            <div className="grid grid-cols-4 gap-2 mt-3 text-center">
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-xs font-bold" style={{ color: p.stock <= p.min ? 'var(--color-danger)' : 'var(--color-text)' }}>{p.stock}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>المخزون</p>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-xs font-bold" style={{ color: 'var(--color-text)' }}>{p.remaining}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>المتبقي</p>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-xs font-bold" style={{ color: 'var(--color-text)' }}>{p.cost} ر.س</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>التكلفة</p>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-xs font-bold" style={{ color: 'var(--color-text)' }}>{p.supplier}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>المورد</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
