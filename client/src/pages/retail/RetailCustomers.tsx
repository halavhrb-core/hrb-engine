import { Users, Search, Plus } from 'lucide-react'
import { useState } from 'react'

const customers = [
  { id: '1', name: 'محمد العتيبي', phone: '0551234567', balance: 2400, visits: 15, lastVisit: '2026-07-20' },
  { id: '2', name: 'عبدالله الشمري', phone: '0559876543', balance: 0, visits: 42, lastVisit: '2026-07-22' },
  { id: '3', name: 'فهد الدوسري', phone: '0541112233', balance: 850, visits: 8, lastVisit: '2026-07-18' },
  { id: '4', name: 'سعد القحطاني', phone: '0567778899', balance: 0, visits: 23, lastVisit: '2026-07-21' },
  { id: '5', name: 'ورشة الأمان', phone: '0112345678', balance: 12500, visits: 67, lastVisit: '2026-07-22' },
]

export default function RetailCustomers() {
  const [search, setSearch] = useState('')
  const filtered = customers.filter(c => c.name.includes(search) || c.phone.includes(search))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-[#0052FF]" />
          <h2 className="text-lg font-semibold text-gray-800">عملاء المتجر</h2>
        </div>
        <button className="flex items-center gap-1 px-3 py-2 bg-[#0052FF] text-white text-xs font-bold rounded-lg">
          <Plus className="w-3 h-3" /> عميل جديد
        </button>
      </div>
      <div className="relative">
        <Search className="absolute right-3 top-2.5 w-4 h-4 text-gray-400" />
        <input type="text" placeholder="بحث بالاسم أو الجوال..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pr-10 pl-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-[#0052FF]" />
      </div>
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-right p-3 text-xs font-bold text-gray-600">العميل</th>
              <th className="text-right p-3 text-xs font-bold text-gray-600">الجوال</th>
              <th className="text-right p-3 text-xs font-bold text-gray-600">الرصيد</th>
              <th className="text-right p-3 text-xs font-bold text-gray-600">الزيارات</th>
              <th className="text-right p-3 text-xs font-bold text-gray-600">آخر زيارة</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(c => (
              <tr key={c.id} className="border-b border-gray-50 hover:bg-blue-50/30">
                <td className="p-3 font-medium text-gray-900">{c.name}</td>
                <td className="p-3 text-gray-500 font-mono">{c.phone}</td>
                <td className="p-3"><span className={`font-bold ${c.balance > 0 ? 'text-red-600' : 'text-green-600'}`}>{c.balance > 0 ? `${c.balance} ر.س` : 'مسدد'}</span></td>
                <td className="p-3 text-gray-600">{c.visits}</td>
                <td className="p-3 text-gray-400 text-xs">{c.lastVisit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
