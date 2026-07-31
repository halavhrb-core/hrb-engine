import { BarChart3, TrendingUp, Package, Truck, CreditCard } from 'lucide-react'

export default function Reports() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-5 h-5 text-blue-600" />
        <h2 className="text-lg font-semibold text-gray-800">التقارير التشغيلية</h2>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <div className="flex items-center gap-2 mb-2">
            <Package className="w-4 h-4 text-blue-600" />
            <span className="text-xs text-gray-500">إجمالي الشحنات</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">156</p>
          <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
            <TrendingUp className="w-3 h-3" /> +12% عن الشهر الماضي
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <div className="flex items-center gap-2 mb-2">
            <Truck className="w-4 h-4 text-purple-600" />
            <span className="text-xs text-gray-500">الرحلات المكتملة</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">89</p>
          <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
            <TrendingUp className="w-3 h-3" /> +8% عن الشهر الماضي
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <div className="flex items-center gap-2 mb-2">
            <CreditCard className="w-4 h-4 text-green-600" />
            <span className="text-xs text-gray-500">الإيرادات</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">245K</p>
          <p className="text-xs text-gray-500 mt-1">ريال سعودي</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <div className="flex items-center gap-2 mb-2">
            <BarChart3 className="w-4 h-4 text-amber-600" />
            <span className="text-xs text-gray-500">نسبة التسليم</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">94.2%</p>
          <p className="text-xs text-green-600 mt-1">في الموعد</p>
        </div>
      </div>

      {/* Chart Placeholder */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <h3 className="font-semibold text-gray-800 mb-4">أداء الشحنات — آخر 30 يوم</h3>
        <div className="h-48 flex items-end justify-between gap-2 px-4">
          {[65, 78, 82, 70, 90, 85, 92, 88, 95, 80, 75, 89].map((v, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-1">
              <div className="w-full bg-blue-500 rounded-t-sm transition-all hover:bg-blue-600" style={{ height: `${v * 1.8}px` }}></div>
              <span className="text-[9px] text-gray-400">{i + 1}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Report Types */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
        <h3 className="font-semibold text-gray-800 mb-3">تقارير متاحة</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {['تقرير الشحنات اليومي', 'تقرير الأسطول', 'تقرير المصروفات', 'تقرير السائقين', 'تقرير الحوادث', 'تقرير الإيرادات'].map((r) => (
            <button key={r} className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors text-right">
              <BarChart3 className="w-4 h-4 text-gray-400" />
              <span className="text-sm text-gray-700">{r}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
