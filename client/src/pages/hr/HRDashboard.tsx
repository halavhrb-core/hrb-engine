import { Users, UserPlus, Clock, Calendar } from 'lucide-react'

const stats = [
  { label: 'إجمالي الموظفين', value: '42', icon: Users, color: 'bg-blue-500' },
  { label: 'حاضرون اليوم', value: '38', icon: Clock, color: 'bg-green-500' },
  { label: 'إجازات نشطة', value: '4', icon: Calendar, color: 'bg-amber-500' },
  { label: 'طلبات توظيف', value: '6', icon: UserPlus, color: 'bg-purple-500' },
]

export default function HRDashboard() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Users className="w-5 h-5 text-blue-600" />
        <h2 className="text-lg font-semibold text-gray-800">الموارد البشرية</h2>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
            <div className={`w-9 h-9 ${s.color} rounded-lg flex items-center justify-center mb-2`}>
              <s.icon className="w-5 h-5 text-white" />
            </div>
            <p className="text-xl font-bold text-gray-900">{s.value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <h3 className="font-semibold text-gray-800 mb-3">الحضور اليوم</h3>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-full border-4 border-green-500 flex items-center justify-center">
              <span className="text-lg font-bold text-green-600">90%</span>
            </div>
            <div className="text-sm text-gray-600 space-y-1">
              <p>حاضر: <span className="font-semibold">38</span></p>
              <p>غائب: <span className="font-semibold text-red-500">2</span></p>
              <p>إجازة: <span className="font-semibold text-amber-500">2</span></p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <h3 className="font-semibold text-gray-800 mb-3">طلبات معلقة</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span>طلب إجازة — أحمد</span><span className="text-amber-600">معلق</span></div>
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span>طلب سلفة — محمد</span><span className="text-amber-600">معلق</span></div>
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span>طلب نقل — خالد</span><span className="text-green-600">معتمد</span></div>
          </div>
        </div>
      </div>
    </div>
  )
}
