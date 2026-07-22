import { useState, useEffect } from 'react'
import { TrendingDown, ArrowLeftRight, Tag, XCircle } from 'lucide-react'
import DeadStockAction from '../../components/DeadStockAction'

interface DeadStockItem {
  id: string
  name: string
  sku: string
  quantity: number
  lastMovement: string
  daysStagnant: number
  value: number
  suggestion: 'transfer' | 'discount' | 'reorder_stop' | 'liquidate'
}

const mockDeadStock: DeadStockItem[] = [
  { id: '1', name: 'قطع غيار محرك ديزل D4', sku: 'SP-D4-001', quantity: 45, lastMovement: '2025-11-15', daysStagnant: 248, value: 12500, suggestion: 'transfer' },
  { id: '2', name: 'إطارات 22.5 بوصة', sku: 'TR-225-008', quantity: 120, lastMovement: '2025-09-20', daysStagnant: 304, value: 48000, suggestion: 'discount' },
  { id: '3', name: 'فلاتر زيت CAT 320', sku: 'FL-CAT-320', quantity: 200, lastMovement: '2025-08-01', daysStagnant: 355, value: 8000, suggestion: 'reorder_stop' },
  { id: '4', name: 'بطاريات 24V قديمة', sku: 'BT-24V-OLD', quantity: 30, lastMovement: '2025-06-10', daysStagnant: 407, value: 15000, suggestion: 'liquidate' },
  { id: '5', name: 'زجاج أمامي شاحنة MAN', sku: 'GL-MAN-FR', quantity: 8, lastMovement: '2025-12-01', daysStagnant: 233, value: 6400, suggestion: 'transfer' },
]

const suggestionConfig = {
  transfer: { label: 'نقل لفرع آخر', color: '#0052CC', icon: ArrowLeftRight, desc: 'يوجد طلب على هذا الصنف في فرع آخر' },
  discount: { label: 'تخفيض سعر', color: '#D97706', icon: Tag, desc: 'تخفيض 20-30% لتسريع الحركة' },
  reorder_stop: { label: 'إيقاف إعادة الطلب', color: '#FF3B30', icon: XCircle, desc: 'إيقاف الشراء حتى نفاد المخزون الحالي' },
  liquidate: { label: 'تصفية', color: '#FF3B30', icon: TrendingDown, desc: 'بيع بسعر التكلفة أو أقل' },
}

export default function DeadStock() {
  const [items, setItems] = useState(mockDeadStock)
  const [apiConnected, setApiConnected] = useState(false)

  useEffect(() => {
    // Try to fetch from real API
    fetch('/api/v1/inventory/dead-stock')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data && Array.isArray(data)) {
          setItems(data)
          setApiConnected(true)
        }
      })
      .catch(() => { /* Use mock data in Staging */ })
  }, [])
  const totalValue = items.reduce((sum, i) => sum + i.value, 0)
  const avgDays = Math.round(items.reduce((sum, i) => sum + i.daysStagnant, 0) / items.length)

  return (
    <div className="space-y-4 animate-fade-in" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-[#0A0A0A]">محرك المخزون الراكد</h1>
          <p className="text-xs text-[#6B7280]">تحليل ذكي للأصناف بطيئة/منعدمة الحركة</p>
        </div>
        <span className="badge-danger">⚠️ {items.length} أصناف</span>
      </div>

      {/* API Status */}
      <div className={`text-center p-2 rounded-xl text-[10px] font-bold ${apiConnected ? 'bg-[#34C75915] text-[#34C759] border border-[#34C759]' : 'bg-[#D9770615] text-[#D97706] border border-[#D97706]'}`}>
        {apiConnected ? '✓ متصل بقاعدة البيانات الحقيقية' : '⚠️ Staging — بيانات تجريبية (المحرك جاهز للربط)'}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="card p-4">
          <p className="text-xs text-[#6B7280]">إجمالي القيمة المجمّدة</p>
          <p className="text-lg font-bold text-[#FF3B30]">{totalValue.toLocaleString()} ر.س</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-[#6B7280]">متوسط أيام الركود</p>
          <p className="text-lg font-bold text-[#D97706]">{avgDays} يوم</p>
        </div>
      </div>

      {/* Dead Stock Items */}
      <div className="space-y-3">
        {items.map(item => {
          const config = suggestionConfig[item.suggestion]
          const Icon = config.icon
          return (
            <div key={item.id} className="card p-4 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#0A0A0A]">{item.name}</h3>
                  <p className="text-xs text-[#6B7280]">{item.sku} • {item.quantity} وحدة</p>
                </div>
                <div className="text-left">
                  <p className="text-sm font-bold text-[#FF3B30]">{item.value.toLocaleString()} ر.س</p>
                  <p className="text-[10px] text-[#6B7280]">{item.daysStagnant} يوم بدون حركة</p>
                </div>
              </div>

              {/* Progress bar for stagnation */}
              <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, (item.daysStagnant / 365) * 100)}%`,
                    background: item.daysStagnant > 300 ? '#FF3B30' : item.daysStagnant > 200 ? '#D97706' : '#0052CC'
                  }}
                />
              </div>

              {/* AI Suggestion */}
              <div className="flex items-center gap-2 p-3 rounded-xl" style={{ background: `${config.color}10` }}>
                <Icon size={16} style={{ color: config.color }} />
                <div className="flex-1">
                  <p className="text-xs font-bold" style={{ color: config.color }}>{config.label}</p>
                  <p className="text-[10px] text-[#6B7280]">{config.desc}</p>
                </div>
              </div>

              {/* Real Action Buttons with API */}
              <DeadStockAction itemId={item.id} itemName={item.name} />
            </div>
          )
        })}
      </div>
    </div>
  )
}
