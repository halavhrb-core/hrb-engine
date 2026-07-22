import { useState } from 'react'
import { ShoppingCart, Plus, Minus, Trash2, CreditCard, Banknote, Smartphone, Search } from 'lucide-react'

interface CartItem {
  id: string
  name: string
  price: number
  qty: number
  barcode: string
}

const sampleProducts = [
  { id: '1', name: 'زيت محرك 5W-30', price: 85, barcode: '6281000001' },
  { id: '2', name: 'فلتر هواء تويوتا', price: 45, barcode: '6281000002' },
  { id: '3', name: 'بطارية 70 أمبير', price: 320, barcode: '6281000003' },
  { id: '4', name: 'إطار 265/65R17', price: 450, barcode: '6281000004' },
  { id: '5', name: 'شمعات إشعال (4)', price: 120, barcode: '6281000005' },
  { id: '6', name: 'سائل تبريد 4L', price: 55, barcode: '6281000006' },
  { id: '7', name: 'فرامل أمامية', price: 280, barcode: '6281000007' },
  { id: '8', name: 'مساحات زجاج', price: 35, barcode: '6281000008' },
]

export default function POSCashier() {
  const [cart, setCart] = useState<CartItem[]>([])
  const [search, setSearch] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'mada'>('cash')

  const filteredProducts = sampleProducts.filter(p => 
    p.name.includes(search) || p.barcode.includes(search)
  )

  const addToCart = (product: typeof sampleProducts[0]) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === product.id)
      if (existing) return prev.map(i => i.id === product.id ? { ...i, qty: i.qty + 1 } : i)
      return [...prev, { ...product, qty: 1 }]
    })
  }

  const updateQty = (id: string, delta: number) => {
    setCart(prev => prev.map(i => i.id === id ? { ...i, qty: Math.max(1, i.qty + delta) } : i))
  }

  const removeItem = (id: string) => setCart(prev => prev.filter(i => i.id !== id))

  const total = cart.reduce((sum, i) => sum + i.price * i.qty, 0)
  const vat = total * 0.15
  const grandTotal = total + vat

  const handleCheckout = () => {
    if (cart.length === 0) return
    alert(`تم إتمام البيع بنجاح\nالإجمالي: ${grandTotal.toFixed(2)} ر.س\nطريقة الدفع: ${paymentMethod === 'cash' ? 'نقدي' : paymentMethod === 'card' ? 'بطاقة' : 'مدى'}`)
    setCart([])
  }

  return (
    <div className="flex flex-col lg:flex-row gap-4 h-[calc(100vh-120px)]">
      {/* Products Panel */}
      <div className="flex-1 flex flex-col">
        <div className="flex items-center gap-2 mb-3">
          <ShoppingCart className="w-5 h-5 text-[#0052FF]" />
          <h2 className="text-lg font-semibold text-gray-800">نقطة البيع (POS)</h2>
        </div>
        <div className="relative mb-3">
          <Search className="absolute right-3 top-2.5 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="بحث بالاسم أو الباركود..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-10 pl-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-[#0052FF]"
          />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 overflow-y-auto flex-1">
          {filteredProducts.map(product => (
            <button
              key={product.id}
              onClick={() => addToCart(product)}
              className="p-3 bg-white border border-gray-100 rounded-xl text-right hover:border-[#0052FF]/40 hover:shadow-md transition-all active:scale-[0.97]"
            >
              <p className="text-sm font-bold text-gray-900 truncate">{product.name}</p>
              <p className="text-xs text-gray-400 mt-0.5">{product.barcode}</p>
              <p className="text-sm font-black text-[#0052FF] mt-1">{product.price} ر.س</p>
            </button>
          ))}
        </div>
      </div>

      {/* Cart Panel */}
      <div className="w-full lg:w-80 bg-white border border-gray-100 rounded-xl shadow-sm flex flex-col">
        <div className="p-3 border-b border-gray-100">
          <h3 className="font-bold text-gray-800 text-sm">السلة ({cart.length} صنف)</h3>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {cart.length === 0 && (
            <p className="text-center text-gray-400 text-sm py-8">السلة فارغة</p>
          )}
          {cart.map(item => (
            <div key={item.id} className="flex items-center gap-2 p-2 bg-gray-50 rounded-lg">
              <div className="flex-1">
                <p className="text-xs font-bold text-gray-800 truncate">{item.name}</p>
                <p className="text-xs text-gray-500">{item.price} × {item.qty}</p>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => updateQty(item.id, -1)} className="w-6 h-6 rounded bg-gray-200 flex items-center justify-center"><Minus className="w-3 h-3" /></button>
                <span className="text-xs font-bold w-5 text-center">{item.qty}</span>
                <button onClick={() => updateQty(item.id, 1)} className="w-6 h-6 rounded bg-[#0052FF] text-white flex items-center justify-center"><Plus className="w-3 h-3" /></button>
                <button onClick={() => removeItem(item.id)} className="w-6 h-6 rounded bg-red-100 text-red-600 flex items-center justify-center mr-1"><Trash2 className="w-3 h-3" /></button>
              </div>
            </div>
          ))}
        </div>
        <div className="p-3 border-t border-gray-100 space-y-2">
          <div className="flex justify-between text-xs text-gray-600"><span>المجموع</span><span>{total.toFixed(2)} ر.س</span></div>
          <div className="flex justify-between text-xs text-gray-600"><span>ضريبة 15%</span><span>{vat.toFixed(2)} ر.س</span></div>
          <div className="flex justify-between text-sm font-black text-gray-900 pt-1 border-t"><span>الإجمالي</span><span>{grandTotal.toFixed(2)} ر.س</span></div>
          <div className="flex gap-1 mt-2">
            <button onClick={() => setPaymentMethod('cash')} className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border ${paymentMethod === 'cash' ? 'border-[#0052FF] bg-blue-50 text-[#0052FF]' : 'border-gray-200 text-gray-500'}`}><Banknote className="w-3 h-3" />نقدي</button>
            <button onClick={() => setPaymentMethod('card')} className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border ${paymentMethod === 'card' ? 'border-[#0052FF] bg-blue-50 text-[#0052FF]' : 'border-gray-200 text-gray-500'}`}><CreditCard className="w-3 h-3" />بطاقة</button>
            <button onClick={() => setPaymentMethod('mada')} className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border ${paymentMethod === 'mada' ? 'border-[#0052FF] bg-blue-50 text-[#0052FF]' : 'border-gray-200 text-gray-500'}`}><Smartphone className="w-3 h-3" />مدى</button>
          </div>
          <button
            onClick={handleCheckout}
            disabled={cart.length === 0}
            className="w-full py-3 bg-[#0052FF] text-white font-bold rounded-xl text-sm disabled:opacity-40 hover:bg-[#003ECB] transition-all active:scale-[0.97]"
          >
            إتمام البيع — {grandTotal.toFixed(2)} ر.س
          </button>
        </div>
      </div>
    </div>
  )
}
