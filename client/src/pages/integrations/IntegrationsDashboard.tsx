import { Plug } from 'lucide-react'

const integrations = [
  { id: 1, name: 'n8n Automation', description: 'أتمتة العمليات والتكاملات', status: 'متصل', lastSync: '14:30', events: 1245 },
  { id: 2, name: 'WhatsApp Business', description: 'إشعارات العملاء والسائقين', status: 'متصل', lastSync: '14:32', events: 856 },
  { id: 3, name: 'Google Maps', description: 'التتبع والتوجيه', status: 'متصل', lastSync: '14:33', events: 3420 },
  { id: 4, name: 'ZATCA (فاتورة)', description: 'الفوترة الإلكترونية', status: 'متصل', lastSync: '14:00', events: 234 },
  { id: 5, name: 'Nafath', description: 'التحقق من الهوية', status: 'متصل', lastSync: '13:45', events: 89 },
  { id: 6, name: 'SMS Gateway', description: 'رسائل SMS للتنبيهات', status: 'متصل', lastSync: '14:20', events: 456 },
  { id: 7, name: 'Email SMTP', description: 'إشعارات البريد الإلكتروني', status: 'متصل', lastSync: '14:25', events: 123 },
  { id: 8, name: 'IoT Gateway', description: 'بوابة الحساسات', status: 'متصل', lastSync: '14:33', events: 8900 },
  { id: 9, name: 'ERP API', description: 'ربط مع أنظمة ERP خارجية', status: 'غير مفعل', lastSync: '-', events: 0 },
  { id: 10, name: 'Telemetry API', description: 'بيانات المركبات عن بعد', status: 'قيد الإعداد', lastSync: '-', events: 0 },
]

export default function IntegrationsDashboard() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>التكاملات</h2>
        <button className="btn-primary text-sm">+ إضافة تكامل</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold" style={{ color: 'var(--color-success)' }}>{integrations.filter(i => i.status === 'متصل').length}</p>
          <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>متصل</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold" style={{ color: 'var(--color-warning)' }}>{integrations.filter(i => i.status === 'قيد الإعداد').length}</p>
          <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>قيد الإعداد</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold" style={{ color: 'var(--color-text-secondary)' }}>{integrations.filter(i => i.status === 'غير مفعل').length}</p>
          <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>غير مفعل</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold" style={{ color: 'var(--color-primary)' }}>{integrations.reduce((a, i) => a + i.events, 0).toLocaleString()}</p>
          <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>إجمالي الأحداث</p>
        </div>
      </div>

      <div className="space-y-3">
        {integrations.map((i) => (
          <div key={i.id} className="card p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: i.status === 'متصل' ? 'var(--color-success-light)' : 'var(--color-surface-alt)' }}>
                <Plug className="w-5 h-5" style={{ color: i.status === 'متصل' ? 'var(--color-success)' : 'var(--color-text-secondary)' }} />
              </div>
              <div>
                <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{i.name}</p>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{i.description}</p>
              </div>
            </div>
            <div className="text-left">
              <span className={i.status === 'متصل' ? 'badge-success' : i.status === 'قيد الإعداد' ? 'badge-warning' : 'badge-danger'}>{i.status}</span>
              {i.lastSync !== '-' && <p className="text-[10px] mt-1" style={{ color: 'var(--color-text-secondary)' }}>آخر مزامنة: {i.lastSync}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
