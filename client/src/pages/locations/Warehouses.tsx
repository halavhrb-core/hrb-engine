import { Warehouse, MapPin, Users, Clock } from 'lucide-react'

const items = [
  { id: 1, name: 'المستودعات - الرياض', manager: 'أحمد محمد', employees: 15, status: 'نشط', hours: '8:00 - 17:00' },
  { id: 2, name: 'المستودعات - جدة', manager: 'خالد عبدالله', employees: 12, status: 'نشط', hours: '7:00 - 16:00' },
  { id: 3, name: 'المستودعات - الدمام', manager: 'سعد العتيبي', employees: 8, status: 'صيانة', hours: '8:00 - 17:00' },
]

export default function Warehouses() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>المستودعات</h2>
        <button className="btn-primary text-sm">+ إضافة</button>
      </div>
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.id} className="card p-4">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(30,64,175,0.08)' }}>
                  <Warehouse className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                </div>
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{item.name}</p>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{item.manager}</p>
                </div>
              </div>
              <span className={item.status === 'نشط' ? 'badge-success' : 'badge-warning'}>{item.status}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <Users className="w-4 h-4 mx-auto mb-1" style={{ color: 'var(--color-text-secondary)' }} />
                <p className="text-xs font-bold" style={{ color: 'var(--color-text)' }}>{item.employees}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>موظف</p>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <Clock className="w-4 h-4 mx-auto mb-1" style={{ color: 'var(--color-text-secondary)' }} />
                <p className="text-[10px] font-bold" style={{ color: 'var(--color-text)' }}>{item.hours}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>ساعات العمل</p>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <MapPin className="w-4 h-4 mx-auto mb-1" style={{ color: 'var(--color-text-secondary)' }} />
                <p className="text-[10px] font-bold" style={{ color: 'var(--color-text)' }}>عرض</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>الخريطة</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
