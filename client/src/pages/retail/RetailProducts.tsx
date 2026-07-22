import { Package, Search, Plus, Filter } from 'lucide-react'
import { useState } from 'react'

const categories = ['الكل', 'زيوت ومحركات', 'فلاتر', 'بطاريات', 'إطارات', 'فرامل', 'إكسسوارات']

const products = [
  { id: '1', name: 'زيت محرك 5W-30 موبيل', category: 'زيوت ومحركات', price: 85, stock: 120, barcode: '6281000001', sku: 'OIL-5W30-M' },
  { id: '2', name: 'فلتر هواء تويوتا كامري', category: 'فلاتر', price: 45, stock: 85, barcode: '6281000002', sku: 'FLT-AIR-TC' },
  { id: '3', name: 'بطارية بوش 70 أمبير', category: 'بطاريات', price: 320, stock: 30, barcode: '6281000003', sku: 'BAT-70A-B' },
  { id: '4', name: 'إطار بريجستون 265/65R17', category: 'إطارات', price: 450, stock: 48, barcode: '6281000004', sku: 'TIR-265-BS' },
  { id: '5', name: 'شمعات إشعال NGK (4)', category: 'إكسسوارات', price: 120, stock: 200, barcode: '6281000005', sku: 'SPK-NGK-4' },
  { id: '6', name: 'سائل تبريد كاسترول 4L', category: 'زيوت ومحركات', price: 55, stock: 95, barcode: '6281000006', sku: 'COL-CST-4L' },
  { id: '7', name: 'فرامل أمامية بريمبو', category: 'فرامل', price: 280, stock: 22, barcode: '6281000007', sku: 'BRK-FRT-BR' },
  { id: '8', name: 'مساحات بوش إيرو', category: 'إكسسوارات', price: 35, stock: 150, barcode: '6281000008', sku: 'WPR-BSH-A' },
]

export default function RetailProducts() {
  const [search, setSearch] = useState('')
  const [activeCategory, setActiveCategory] = useState('الكل')

  const filtered = products.filter(p => {
    const matchSearch = p.name.includes(search) || p.barcode.includes(search) || p.sku.includes(search)
    const matchCategory = activeCategory === 'الكل' || p.category === activeCategory
    return matchSearch && matchCategory
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Package className="w-5 h-5 text-[#0052FF]" />
          <h2 className="text-lg font-semibold text-gray-800">المنتجات والأصناف</h2>
        </div>
        <button className="flex items-center gap-1 px-3 py-2 bg-[#0052FF] text-white text-xs font-bold rounded-lg">
          <Plus className="w-3 h-3" /> إضافة صنف
        </button>
      </div>

      <div className="flex gap-2 items-center">
        <div className="relative flex-1">
          <Search className="absolute right-3 top-2.5 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="بحث بالاسم أو الباركود أو SKU..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-10 pl-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-[#0052FF]"
          />
        </div>
        <button className="p-2.5 border border-gray-200 rounded-xl"><Filter className="w-4 h-4 text-gray-500" /></button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${activeCategory === cat ? 'bg-[#0052FF] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-right p-3 text-xs font-bold text-gray-600">الصنف</th>
              <th className="text-right p-3 text-xs font-bold text-gray-600">التصنيف</th>
              <th className="text-right p-3 text-xs font-bold text-gray-600">السعر</th>
              <th className="text-right p-3 text-xs font-bold text-gray-600">المخزون</th>
              <th className="text-right p-3 text-xs font-bold text-gray-600">SKU</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(p => (
              <tr key={p.id} className="border-b border-gray-50 hover:bg-blue-50/30">
                <td className="p-3 font-medium text-gray-900">{p.name}</td>
                <td className="p-3 text-gray-500">{p.category}</td>
                <td className="p-3 font-bold text-[#0052FF]">{p.price} ر.س</td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${p.stock < 30 ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}>
                    {p.stock}
                  </span>
                </td>
                <td className="p-3 text-gray-400 font-mono text-xs">{p.sku}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
