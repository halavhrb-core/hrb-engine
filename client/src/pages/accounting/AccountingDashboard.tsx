import { Calculator, TrendingUp, TrendingDown, CreditCard, Landmark, Receipt, FileText } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import InvoiceForm from '../../components/accounting/InvoiceForm'

const stats = [
  { label: 'إجمالي الإيرادات', value: '1,245,000', icon: TrendingUp, color: 'bg-green-500', suffix: 'ر.س' },
  { label: 'إجمالي المصروفات', value: '876,000', icon: TrendingDown, color: 'bg-red-500', suffix: 'ر.س' },
  { label: 'صافي الربح', value: '369,000', icon: Calculator, color: 'bg-blue-500', suffix: 'ر.س' },
  { label: 'فواتير معلقة', value: '12', icon: Receipt, color: 'bg-amber-500', suffix: '' },
]

const quickLinks = [
  { path: '/accounting/chart-of-accounts', label: 'دليل الحسابات', icon: FileText },
  { path: '/accounting/journal-entries', label: 'قيد جديد', icon: Receipt },
  { path: '/accounting/invoices', label: 'فاتورة جديدة', icon: CreditCard },
  { path: '/accounting/banks', label: 'البنوك', icon: Landmark },
]

export default function AccountingDashboard() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Calculator className="w-5 h-5 text-blue-600" />
        <h2 className="text-lg font-semibold text-gray-800">المحاسبة والمالية</h2>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
            <div className={`w-9 h-9 ${s.color} rounded-lg flex items-center justify-center mb-2`}>
              <s.icon className="w-5 h-5 text-white" />
            </div>
            <p className="text-xl font-bold text-gray-900">{s.value} <span className="text-xs text-gray-500">{s.suffix}</span></p>
            <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
        <h3 className="font-semibold text-gray-800 mb-3">إجراءات سريعة</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {quickLinks.map((l) => (
            <NavLink key={l.path} to={l.path} className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors">
              <l.icon className="w-5 h-5 text-blue-600" />
              <span className="text-sm font-medium text-blue-700">{l.label}</span>
            </NavLink>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <h3 className="font-semibold text-gray-800 mb-3">آخر القيود</h3>
          <div className="space-y-2 text-sm text-gray-600">
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span>قيد رواتب يوليو</span><span className="text-red-600">-125,000</span></div>
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span>إيراد شحنات أسبوع 29</span><span className="text-green-600">+89,000</span></div>
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span>مصروف وقود</span><span className="text-red-600">-12,400</span></div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <h3 className="font-semibold text-gray-800 mb-3">حالة البنوك</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span className="text-gray-600">الراجحي — جاري</span><span className="font-semibold">456,000 ر.س</span></div>
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span className="text-gray-600">الأهلي — جاري</span><span className="font-semibold">234,000 ر.س</span></div>
            <div className="flex justify-between p-2 bg-gray-50 rounded"><span className="text-gray-600">الإنماء — ادخار</span><span className="font-semibold">180,000 ر.س</span></div>
          </div>
        </div>
      </div>

      {/* Invoice Form with VAT Toggle */}
      <InvoiceForm />
    </div>
  )
}
