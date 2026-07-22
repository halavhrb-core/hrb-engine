import { ClipboardCheck } from 'lucide-react'

const counts = [
  { id: 1, name: 'جرد شهري - يوليو 2026', type: 'دوري', status: 'قيد التنفيذ', progress: 65, date: '2026-07-20', items: 450, discrepancies: 12 },
  { id: 2, name: 'جرد مفاجئ - مستودع الدمام', type: 'مفاجئ', status: 'مكتمل', progress: 100, date: '2026-07-15', items: 120, discrepancies: 3 },
  { id: 3, name: 'جرد شهري - يونيو 2026', type: 'دوري', status: 'مكتمل', progress: 100, date: '2026-06-20', items: 445, discrepancies: 8 },
]

export default function InventoryStockCount() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>الجرد</h2>
        <button className="btn-primary text-sm">+ جرد جديد</button>
      </div>
      <div className="space-y-3">
        {counts.map((c) => (
          <div key={c.id} className="card p-4">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(30,64,175,0.08)' }}>
                  <ClipboardCheck className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                </div>
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{c.name}</p>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{c.type} • {c.date}</p>
                </div>
              </div>
              <span className={c.status === 'مكتمل' ? 'badge-success' : 'badge-warning'}>{c.status}</span>
            </div>
            <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-alt)' }}>
              <div className="h-full rounded-full" style={{ width: c.progress + '%', background: c.progress === 100 ? 'var(--color-success)' : 'var(--color-primary)' }}></div>
            </div>
            <div className="flex justify-between mt-2 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              <span>{c.items} صنف</span>
              <span style={{ color: c.discrepancies > 5 ? 'var(--color-danger)' : 'var(--color-text-secondary)' }}>{c.discrepancies} فروقات</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
