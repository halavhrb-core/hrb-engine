import { Package, Plus, Search, Filter, Shield } from 'lucide-react'

const shipments = [
  { id: 'SH-A1B2C3', customer: 'شركة المراعي', from: 'الرياض', to: 'جدة', weight: '12 طن', status: 'في الطريق', statusColor: 'bg-blue-100 text-blue-700', insured: true, value: '85,000' },
  { id: 'SH-D4E5F6', customer: 'مصنع الحديد', from: 'الدمام', to: 'الرياض', weight: '25 طن', status: 'تم التسليم', statusColor: 'bg-green-100 text-green-700', insured: true, value: '150,000' },
  { id: 'SH-G7H8I9', customer: 'شركة سابك', from: 'الجبيل', to: 'ينبع', weight: '18 طن', status: 'بانتظار الاستلام', statusColor: 'bg-amber-100 text-amber-700', insured: true, value: '120,000' },
  { id: 'SH-J0K1L2', customer: 'مجموعة بن داود', from: 'جدة', to: 'أبها', weight: '8 طن', status: 'مسندة', statusColor: 'bg-purple-100 text-purple-700', insured: true, value: '45,000' },
  { id: 'SH-M3N4O5', customer: 'شركة نادك', from: 'حائل', to: 'الرياض', weight: '15 طن', status: 'مسودة', statusColor: 'bg-gray-100 text-gray-700', insured: false, value: '72,000' },
]

export default function Shipments() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Package className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold text-gray-800">الشحنات</h2>
          <span className="bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded-full">{shipments.length}</span>
        </div>
        <button className="flex items-center gap-1.5 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
          <Plus className="w-4 h-4" />
          شحنة جديدة
        </button>
      </div>

      {/* Insurance Banner */}
      <div className="bg-green-50 border border-green-200 rounded-lg p-3 flex items-center gap-2">
        <Shield className="w-5 h-5 text-green-600" />
        <p className="text-sm text-green-700">تأمين مسؤولية الناقل نشط — سقف 1,000,000 ر.س — تفعيل تلقائي لكل شحنة</p>
      </div>

      {/* Search & Filter */}
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input type="text" placeholder="بحث بالرقم أو العميل..." className="w-full pr-9 pl-4 py-2.5 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        <button className="flex items-center gap-1.5 px-4 py-2.5 bg-white border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">
          <Filter className="w-4 h-4" />
          تصفية
        </button>
      </div>

      {/* Shipments List */}
      <div className="space-y-2">
        {shipments.map((s) => (
          <div key={s.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 hover:border-blue-200 transition-colors cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-medium text-blue-600">{s.id}</span>
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${s.statusColor}`}>{s.status}</span>
              </div>
              <div className="flex items-center gap-2">
                {s.insured && (
                  <span className="text-[10px] bg-green-50 text-green-700 px-2 py-0.5 rounded-full flex items-center gap-0.5">
                    <Shield className="w-3 h-3" /> مؤمّنة
                  </span>
                )}
                <span className="text-sm font-semibold text-gray-900">{s.value} ر.س</span>
              </div>
            </div>
            <p className="text-sm font-medium text-gray-800">{s.customer}</p>
            <div className="flex items-center justify-between mt-2">
              <p className="text-xs text-gray-500">{s.from} → {s.to}</p>
              <p className="text-xs text-gray-500">{s.weight}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
