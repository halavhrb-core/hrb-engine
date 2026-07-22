import { ClipboardList, Plus, Clock, CheckCircle, XCircle } from 'lucide-react'

const requests = [
  { id: 'TR-A1B2C3', customer: 'شركة المراعي', from: 'الرياض', to: 'جدة', cargo: 'مواد غذائية', weight: '12 طن', status: 'معلق', date: '2026-07-20' },
  { id: 'TR-D4E5F6', customer: 'مصنع الحديد', from: 'الدمام', to: 'الرياض', cargo: 'حديد تسليح', weight: '25 طن', status: 'مقبول', date: '2026-07-19' },
  { id: 'TR-G7H8I9', customer: 'شركة سابك', from: 'الجبيل', to: 'ينبع', cargo: 'مواد كيميائية', weight: '18 طن', status: 'مرفوض', date: '2026-07-18' },
  { id: 'TR-J0K1L2', customer: 'مجموعة بن داود', from: 'جدة', to: 'أبها', cargo: 'مواد استهلاكية', weight: '8 طن', status: 'معلق', date: '2026-07-20' },
]

const statusConfig: Record<string, { icon: any; color: string }> = {
  'معلق': { icon: Clock, color: 'bg-amber-100 text-amber-700' },
  'مقبول': { icon: CheckCircle, color: 'bg-green-100 text-green-700' },
  'مرفوض': { icon: XCircle, color: 'bg-red-100 text-red-700' },
}

export default function TransportRequests() {
  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold text-gray-800">طلبات النقل</h2>
        </div>
        <button className="flex items-center gap-1.5 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
          <Plus className="w-4 h-4" />
          طلب جديد
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-right px-4 py-3 font-medium text-gray-600">رقم الطلب</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">العميل</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">من</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">إلى</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">البضاعة</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">الوزن</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">الحالة</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">التاريخ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {requests.map((r) => {
                const sc = statusConfig[r.status]
                return (
                  <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-mono text-blue-600 font-medium">{r.id}</td>
                    <td className="px-4 py-3 text-gray-800">{r.customer}</td>
                    <td className="px-4 py-3 text-gray-600">{r.from}</td>
                    <td className="px-4 py-3 text-gray-600">{r.to}</td>
                    <td className="px-4 py-3 text-gray-600">{r.cargo}</td>
                    <td className="px-4 py-3 text-gray-600">{r.weight}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${sc.color}`}>
                        <sc.icon className="w-3 h-3" />
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{r.date}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
