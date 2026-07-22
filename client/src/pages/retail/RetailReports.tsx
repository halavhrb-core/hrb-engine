import { BarChart3, TrendingUp, Calendar } from 'lucide-react'

export default function RetailReports() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-5 h-5 text-[#0052FF]" />
        <h2 className="text-lg font-semibold text-gray-800">تقارير المبيعات</h2>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <div className="flex items-center gap-2 mb-3">
            <Calendar className="w-4 h-4 text-[#0052FF]" />
            <h3 className="text-sm font-bold text-gray-800">مبيعات اليوم</h3>
          </div>
          <p className="text-2xl font-black text-[#0052FF]">24,500 <span className="text-xs text-gray-500">ر.س</span></p>
          <p className="text-xs text-green-600 mt-1">+18% عن أمس</p>
          <div className="flex items-end gap-0.5 h-12 mt-3">
            {[30, 45, 60, 40, 75, 55, 80, 65, 90, 70, 85, 95].map((h, i) => (
              <div key={i} className="flex-1 bg-[#0052FF] rounded-t" style={{ height: `${h}%`, opacity: 0.3 + (h / 100) * 0.7 }}></div>
            ))}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <h3 className="text-sm font-bold text-gray-800">مبيعات الأسبوع</h3>
          </div>
          <p className="text-2xl font-black text-emerald-600">156,200 <span className="text-xs text-gray-500">ر.س</span></p>
          <p className="text-xs text-green-600 mt-1">+12% عن الأسبوع الماضي</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-gray-800">مبيعات الشهر</h3>
          </div>
          <p className="text-2xl font-black text-amber-600">847,000 <span className="text-xs text-gray-500">ر.س</span></p>
          <p className="text-xs text-green-600 mt-1">+8% عن الشهر الماضي</p>
        </div>
      </div>
      <div className="bg-white rounded-xl border border-gray-100 p-4">
        <h3 className="font-bold text-gray-800 mb-3">أكثر الأصناف مبيعاً</h3>
        <div className="space-y-2">
          {[
            { name: 'زيت محرك 5W-30', sold: 245, revenue: 20825 },
            { name: 'إطار 265/65R17', sold: 48, revenue: 21600 },
            { name: 'بطارية 70 أمبير', sold: 32, revenue: 10240 },
            { name: 'فرامل أمامية', sold: 28, revenue: 7840 },
            { name: 'فلتر هواء', sold: 156, revenue: 7020 },
          ].map((item, i) => (
            <div key={i} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#0052FF] text-white text-xs flex items-center justify-center font-bold">{i + 1}</span>
                <span className="text-sm font-medium text-gray-800">{item.name}</span>
              </div>
              <div className="text-left">
                <p className="text-xs font-bold text-[#0052FF]">{item.revenue.toLocaleString()} ر.س</p>
                <p className="text-[10px] text-gray-400">{item.sold} وحدة</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

