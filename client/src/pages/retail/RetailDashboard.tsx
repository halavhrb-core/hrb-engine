import { Store, ShoppingCart, CreditCard, Package, TrendingUp, Users } from 'lucide-react'
import { NavLink } from 'react-router-dom'

const stats = [
  { label: 'مبيعات اليوم', value: '24,500', icon: TrendingUp, color: 'bg-[#0052FF]', suffix: 'ر.س' },
  { label: 'عدد الفواتير', value: '47', icon: CreditCard, color: 'bg-emerald-500', suffix: '' },
  { label: 'أصناف نشطة', value: '1,240', icon: Package, color: 'bg-amber-500', suffix: '' },
  { label: 'عملاء اليوم', value: '32', icon: Users, color: 'bg-purple-500', suffix: '' },
]

const quickLinks = [
  { path: '/retail/pos', label: 'نقطة البيع (POS)', icon: ShoppingCart },
  { path: '/retail/products', label: 'المنتجات والأصناف', icon: Package },
  { path: '/retail/customers', label: 'العملاء', icon: Users },
  { path: '/retail/reports', label: 'تقارير المبيعات', icon: TrendingUp },
]

export default function RetailDashboard() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Store className="w-5 h-5 text-[#0052FF]" />
        <h2 className="text-lg font-semibold text-gray-800">إدارة المتاجر والتجزئة</h2>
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
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {quickLinks.map((link) => (
            <NavLink key={link.path} to={link.path} className="flex items-center gap-2 p-3 rounded-lg border border-gray-100 hover:border-[#0052FF]/30 hover:bg-blue-50/50 transition-all">
              <link.icon className="w-4 h-4 text-[#0052FF]" />
              <span className="text-sm font-medium text-gray-700">{link.label}</span>
            </NavLink>
          ))}
        </div>
      </div>
    </div>
  )
}
