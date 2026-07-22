import { useState } from 'react'
import { Camera, MapPin } from 'lucide-react'
import BarcodeScanner from '../../components/BarcodeScanner'

const cameras = [
  { id: 1, name: 'كاميرا بوابة المستودع الرئيسي', type: 'CCTV', location: 'مستودع السلي', status: 'نشط', events: 12, lastEvent: 'حركة مشبوهة 14:20' },
  { id: 2, name: 'كاميرا لوحات ANPR', type: 'ANPR', location: 'بوابة الدخول', status: 'نشط', events: 156, lastEvent: 'لوحة جديدة 14:30' },
  { id: 3, name: 'داشكام شاحنة SH-001', type: 'Dashcam', location: 'طريق الرياض-الدمام', status: 'نشط', events: 3, lastEvent: 'فرملة مفاجئة 13:45' },
  { id: 4, name: 'كاميرا مستودع التبريد', type: 'CCTV', location: 'مستودع التبريد', status: 'نشط', events: 5, lastEvent: 'فتح باب 14:10' },
  { id: 5, name: 'كاميرا المصنع - خط 1', type: 'Factory', location: 'مصنع الدمام', status: 'غير متصل', events: 0, lastEvent: 'انقطاع 12:00' },
]

export default function Cameras() {
  const [scannedId, setScannedId] = useState('')
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>الكاميرات</h2>
        <span className="text-xs px-3 py-1 rounded-full" style={{ background: 'var(--color-success-light)', color: 'var(--color-success)' }}>{cameras.filter(c => c.status === 'نشط').length}/{cameras.length} متصل</span>
      </div>
      {/* Camera ID Scanner */}
      <div className="card p-4">
        <BarcodeScanner
          onScan={(code) => setScannedId(code)}
          label="إضافة كاميرا جديدة (مسح Serial/IP)"
          placeholder="أدخل رقم الكاميرا أو IP..."
        />
        {scannedId && (
          <div className="mt-2 p-2 bg-[#34C75915] rounded-lg border border-[#34C759]">
            <p className="text-[10px] text-[#34C759] font-bold">✓ تم المسح: {scannedId}</p>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {cameras.map((c) => (
          <div key={c.id} className="card p-4">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center" style={{ background: c.status === 'نشط' ? 'rgba(30,64,175,0.08)' : 'var(--color-danger-light)' }}>
                <Camera className="w-5 h-5" style={{ color: c.status === 'نشط' ? 'var(--color-primary)' : 'var(--color-danger)' }} />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{c.name}</p>
                  <span className={c.status === 'نشط' ? 'badge-success' : 'badge-danger'}>{c.status}</span>
                </div>
                <div className="flex items-center gap-2 mt-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  <MapPin className="w-3 h-3" /> {c.location}
                  <span>•</span>
                  <span>{c.type}</span>
                </div>
                <div className="flex items-center justify-between mt-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{c.events} حدث اليوم</span>
                  <span className="text-xs" style={{ color: c.lastEvent.includes('مشبوهة') || c.lastEvent.includes('انقطاع') ? 'var(--color-danger)' : 'var(--color-text-secondary)' }}>{c.lastEvent}</span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
