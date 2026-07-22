import { useState } from 'react'
import { Search, Filter, QrCode } from 'lucide-react'
import BarcodeScanner from '../../components/BarcodeScanner'

const items = [
  { id: 1, name: 'إطارات 315/80R22.5', sku: 'TIR-001', barcode: '6281234567890', qty: 120, min: 20, unit: 'حبة', category: 'إطارات', status: 'متوفر' },
  { id: 2, name: 'زيت محرك 15W-40 (20L)', sku: 'OIL-002', barcode: '6281234567891', qty: 85, min: 30, unit: 'جالون', category: 'زيوت', status: 'متوفر' },
  { id: 3, name: 'فلتر هواء CAT C15', sku: 'FLT-003', barcode: '6281234567892', qty: 15, min: 20, unit: 'حبة', category: 'فلاتر', status: 'منخفض' },
  { id: 4, name: 'بطارية 12V 200AH', sku: 'BAT-004', barcode: '6281234567893', qty: 8, min: 10, unit: 'حبة', category: 'كهرباء', status: 'منخفض' },
  { id: 5, name: 'تيل فرامل أمامي', sku: 'BRK-005', barcode: '6281234567894', qty: 45, min: 15, unit: 'طقم', category: 'فرامل', status: 'متوفر' },
]

export default function InventoryItems() {
  const [scannedBarcode, setScannedBarcode] = useState('')
  return (
    <div className="space-y-4">
      {/* Barcode Scanner */}
      <div className="card p-4">
        <BarcodeScanner
          onScan={(code) => setScannedBarcode(code)}
          label="مسح باركود الصنف"
          placeholder="أدخل الباركود يدوياً..."
        />
        {scannedBarcode && (
          <div className="mt-2 p-2 bg-[#34C75915] rounded-lg border border-[#34C759]">
            <p className="text-[10px] text-[#34C759] font-bold">✓ تم المسح: {scannedBarcode}</p>
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1 relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--color-text-secondary)' }} />
          <input type="text" placeholder="بحث بالاسم أو الباركود..." className="w-full pr-10 pl-4 py-3 rounded-xl border text-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }} />
        </div>
        <button className="p-3 rounded-xl border" style={{ borderColor: 'var(--color-border)' }}>
          <Filter className="w-4 h-4" style={{ color: 'var(--color-text-secondary)' }} />
        </button>
        <button className="p-3 rounded-xl border" style={{ borderColor: 'var(--color-border)' }}>
          <QrCode className="w-4 h-4" style={{ color: 'var(--color-text-secondary)' }} />
        </button>
      </div>

      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.id} className="card p-4">
            <div className="flex items-start justify-between mb-2">
              <div>
                <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{item.name}</p>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{item.sku} • {item.category}</p>
              </div>
              <span className={item.status === 'متوفر' ? 'badge-success' : 'badge-danger'}>{item.status}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-3">
              <div className="text-center p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>{item.qty}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>المتاح</p>
              </div>
              <div className="text-center p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-sm font-bold" style={{ color: item.qty <= item.min ? 'var(--color-danger)' : 'var(--color-text)' }}>{item.min}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>الحد الأدنى</p>
              </div>
              <div className="text-center p-2 rounded-lg" style={{ background: 'var(--color-surface-alt)' }}>
                <p className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>{item.unit}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>الوحدة</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
