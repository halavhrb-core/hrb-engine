import { HardHat, FolderOpen, Clock, CheckCircle, AlertTriangle } from 'lucide-react'


const stats = [
  { label: 'مشاريع نشطة', value: '4', icon: FolderOpen, color: 'bg-blue-500' },
  { label: 'عقود سارية', value: '7', icon: CheckCircle, color: 'bg-green-500' },
  { label: 'مستخلصات معلقة', value: '3', icon: Clock, color: 'bg-amber-500' },
  { label: 'مخاطر مفتوحة', value: '2', icon: AlertTriangle, color: 'bg-red-500' },
]

export default function ProjectsDashboard() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <HardHat className="w-5 h-5 text-blue-600" />
        <h2 className="text-lg font-semibold text-gray-800">المشاريع والمقاولات</h2>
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
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
        <h3 className="font-semibold text-gray-800 mb-3">المشاريع النشطة</h3>
        <div className="space-y-2">
          {['مشروع توسعة مستودع السلي', 'مشروع صيانة أسطول المنطقة الشرقية', 'مشروع إنشاء محطة فرز جدة', 'مشروع تجهيز مركز التوزيع'].map((p, i) => (
            <div key={i} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
              <span className="text-sm text-gray-700">{p}</span>
              <div className="flex items-center gap-2">
                <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-500 rounded-full" style={{ width: `${[65, 40, 85, 20][i]}%` }}></div>
                </div>
                <span className="text-xs text-gray-500">{[65, 40, 85, 20][i]}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
