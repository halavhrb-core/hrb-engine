import { Building2, Plus, Search } from 'lucide-react'

const customers = [
  { id: 'C-001', name: 'شركة المراعي', type: 'B2B', city: 'الرياض', shipments: 45, revenue: '380,000', active: true },
  { id: 'C-002', name: 'مصنع الحديد المتحد', type: 'B2B', city: 'الدمام', shipments: 23, revenue: '520,000', active: true },
  { id: 'C-003', name: 'شركة سابك', type: 'B2B', city: 'الجبيل', shipments: 67, revenue: '890,000', active: true },
  { id: 'C-004', name: 'مجموعة بن داود', type: 'B2B', city: 'جدة', shipments: 12, revenue: '145,000', active: true },
  { id: 'C-005', name: 'شركة نادك', type: 'B2B', city: 'حائل', shipments: 8, revenue: '95,000', active: false },
]

export default function Customers() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold text-gray-800">العملاء</h2>
        </div>
        <button className="flex items-center gap-1.5 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
          <Plus className="w-4 h-4" />
          عميل جديد
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input type="text" placeholder="بحث بالاسم أو المدينة..." className="w-full pr-9 pl-4 py-2.5 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
      </div>

      <div className="space-y-2">
        {customers.map((c) => (
          <div key={c.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 hover:border-blue-200 transition-colors cursor-pointer">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
                  <Building2 className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-800">{c.name}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${c.active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {c.active ? 'نشط' : 'غير نشط'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">{c.type} • {c.city} • {c.id}</p>
                </div>
              </div>
              <div className="text-left hidden sm:block">
                <p className="text-sm font-semibold text-gray-900">{c.revenue} ر.س</p>
                <p className="text-xs text-gray-500">{c.shipments} شحنة</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
