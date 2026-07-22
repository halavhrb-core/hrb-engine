import { Receipt, Plus, Fuel, Wrench, CreditCard } from 'lucide-react'

const expenses = [
  { id: 1, type: 'وقود', amount: 850, vehicle: 'أ ب ج 1234', driver: 'أحمد محمد', date: '2026-07-20', approved: true },
  { id: 2, type: 'صيانة', amount: 2400, vehicle: 'د ه و 5678', driver: 'خالد عبدالله', date: '2026-07-19', approved: false },
  { id: 3, type: 'رسوم طريق', amount: 150, vehicle: 'ز ح ط 9012', driver: 'فهد سعود', date: '2026-07-20', approved: true },
  { id: 4, type: 'وقود', amount: 920, vehicle: 'ي ك ل 3456', driver: 'عمر يوسف', date: '2026-07-20', approved: true },
  { id: 5, type: 'إطارات', amount: 3600, vehicle: 'أ ب ج 1234', driver: 'أحمد محمد', date: '2026-07-18', approved: false },
]

const typeIcons: Record<string, any> = {
  'وقود': Fuel,
  'صيانة': Wrench,
  'رسوم طريق': CreditCard,
  'إطارات': Wrench,
}

export default function Expenses() {
  const total = expenses.reduce((s, e) => s + e.amount, 0)
  const approved = expenses.filter(e => e.approved).reduce((s, e) => s + e.amount, 0)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Receipt className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold text-gray-800">المصروفات</h2>
        </div>
        <button className="flex items-center gap-1.5 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
          <Plus className="w-4 h-4" />
          مصروف جديد
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs text-gray-500">إجمالي المصروفات</p>
          <p className="text-xl font-bold text-gray-900 mt-1">{total.toLocaleString()} ر.س</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs text-gray-500">المعتمدة</p>
          <p className="text-xl font-bold text-green-600 mt-1">{approved.toLocaleString()} ر.س</p>
        </div>
      </div>

      {/* List */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm divide-y divide-gray-50">
        {expenses.map((exp) => {
          const Icon = typeIcons[exp.type] || Receipt
          return (
            <div key={exp.id} className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-gray-600" />
                </div>
                <div>
                  <p className="font-medium text-gray-800 text-sm">{exp.type}</p>
                  <p className="text-xs text-gray-500">{exp.vehicle} — {exp.driver}</p>
                </div>
              </div>
              <div className="text-left">
                <p className="font-semibold text-gray-900">{exp.amount.toLocaleString()} ر.س</p>
                <span className={`text-xs ${exp.approved ? 'text-green-600' : 'text-amber-600'}`}>
                  {exp.approved ? 'معتمد' : 'بانتظار الاعتماد'}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
