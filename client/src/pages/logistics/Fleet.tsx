import { useState } from 'react'
import { Truck, Plus, Search, Filter, X, CheckCircle } from 'lucide-react'

interface Vehicle {
  id: string
  plate: string
  type: string
  status: string
  driver: string
  km: string
}

const initialVehicles: Vehicle[] = [
  { id: 'V-001', plate: 'أ ب ج 1234', type: 'شاحنة ثقيلة', status: 'نشطة', driver: 'أحمد محمد', km: '145,230' },
  { id: 'V-002', plate: 'د هـ و 5678', type: 'شاحنة متوسطة', status: 'نشطة', driver: 'خالد عبدالله', km: '98,450' },
  { id: 'V-003', plate: 'ز ح ط 9012', type: 'فان نقل', status: 'صيانة', driver: '—', km: '67,800' },
  { id: 'V-004', plate: 'ي ك ل 3456', type: 'شاحنة ثقيلة', status: 'نشطة', driver: 'فهد سعود', km: '210,100' },
  { id: 'V-005', plate: 'م ن س 7890', type: 'مقطورة', status: 'متوقفة', driver: '—', km: '55,600' },
]

export default function Fleet() {
  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles)
  const [showForm, setShowForm] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [form, setForm] = useState({
    plate1: '', plate2: '', plate3: '', plateNum: '',
    type: 'شاحنة ثقيلة',
    driver: '',
    chassisNo: '',
    year: '',
    color: '',
    insuranceExpiry: '',
    licenseExpiry: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const plate = `${form.plate1} ${form.plate2} ${form.plate3} ${form.plateNum}`
    const newVehicle: Vehicle = {
      id: `V-${String(vehicles.length + 1).padStart(3, '0')}`,
      plate,
      type: form.type,
      status: 'نشطة',
      driver: form.driver || '—',
      km: '0',
    }

    // Try API call
    try {
      await fetch('/api/v5/fleet/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, plate })
      })
    } catch {
      // Staging — save locally
    }

    setVehicles([newVehicle, ...vehicles])
    setShowForm(false)
    setSuccessMsg(`تم تسجيل المركبة (${plate}) بنجاح`)
    setForm({ plate1: '', plate2: '', plate3: '', plateNum: '', type: 'شاحنة ثقيلة', driver: '', chassisNo: '', year: '', color: '', insuranceExpiry: '', licenseExpiry: '' })
    setTimeout(() => setSuccessMsg(''), 4000)
  }

  const filtered = vehicles.filter(v =>
    v.plate.includes(searchQuery) || v.id.includes(searchQuery) || v.type.includes(searchQuery) || v.driver.includes(searchQuery)
  )

  return (
    <div className="space-y-4 p-1" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0A0A0A]">إدارة الأسطول</h2>
          <p className="text-[#6B7280] text-xs mt-1">{vehicles.length} مركبة مسجلة</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 bg-[#0052CC] hover:bg-[#003d99] text-white rounded-xl py-3 px-5 text-sm font-bold transition-all min-h-[48px] shadow-sm"
        >
          <Plus size={16} />
          إضافة شاحنة
        </button>
      </div>

      {/* Success Message */}
      {successMsg && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-[#34C75915] border border-[#34C759]">
          <CheckCircle size={16} className="text-[#34C759]" />
          <p className="text-xs font-bold text-[#34C759]">{successMsg}</p>
        </div>
      )}

      {/* Add Vehicle Form Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[85vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-gray-200 sticky top-0 bg-white rounded-t-2xl">
              <h3 className="text-sm font-bold text-[#0A0A0A]">تسجيل شاحنة جديدة</h3>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-xl hover:bg-gray-100">
                <X size={18} className="text-[#6B7280]" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 space-y-4">
              {/* Plate Number */}
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-2">رقم اللوحة</label>
                <div className="grid grid-cols-4 gap-2">
                  <input
                    type="text"
                    placeholder="حرف"
                    maxLength={1}
                    required
                    value={form.plate1}
                    onChange={e => setForm({...form, plate1: e.target.value})}
                    className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-center text-sm font-bold focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                  />
                  <input
                    type="text"
                    placeholder="حرف"
                    maxLength={1}
                    required
                    value={form.plate2}
                    onChange={e => setForm({...form, plate2: e.target.value})}
                    className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-center text-sm font-bold focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                  />
                  <input
                    type="text"
                    placeholder="حرف"
                    maxLength={1}
                    required
                    value={form.plate3}
                    onChange={e => setForm({...form, plate3: e.target.value})}
                    className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-center text-sm font-bold focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                  />
                  <input
                    type="text"
                    placeholder="أرقام"
                    maxLength={4}
                    required
                    value={form.plateNum}
                    onChange={e => setForm({...form, plateNum: e.target.value})}
                    className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-center text-sm font-bold focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                  />
                </div>
              </div>

              {/* Vehicle Type */}
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-2">نوع المركبة</label>
                <select
                  value={form.type}
                  onChange={e => setForm({...form, type: e.target.value})}
                  className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-sm bg-white focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                >
                  <option>شاحنة ثقيلة</option>
                  <option>شاحنة متوسطة</option>
                  <option>فان نقل</option>
                  <option>مقطورة</option>
                  <option>سيارة توصيل</option>
                  <option>تريلا</option>
                </select>
              </div>

              {/* Chassis Number */}
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-2">رقم الهيكل (VIN)</label>
                <input
                  type="text"
                  placeholder="مثال: 1HGBH41JXMN109186"
                  maxLength={17}
                  value={form.chassisNo}
                  onChange={e => setForm({...form, chassisNo: e.target.value})}
                  className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-sm focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                />
              </div>

              {/* Year + Color */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-2">سنة الصنع</label>
                  <input
                    type="number"
                    placeholder="2024"
                    min={2000}
                    max={2030}
                    value={form.year}
                    onChange={e => setForm({...form, year: e.target.value})}
                    className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-sm focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-2">اللون</label>
                  <input
                    type="text"
                    placeholder="أبيض"
                    value={form.color}
                    onChange={e => setForm({...form, color: e.target.value})}
                    className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-sm focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                  />
                </div>
              </div>

              {/* Driver */}
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-2">السائق المسؤول</label>
                <input
                  type="text"
                  placeholder="اسم السائق (اختياري)"
                  value={form.driver}
                  onChange={e => setForm({...form, driver: e.target.value})}
                  className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-sm focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                />
              </div>

              {/* Insurance Expiry */}
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-2">تاريخ انتهاء التأمين</label>
                <input
                  type="date"
                  value={form.insuranceExpiry}
                  onChange={e => setForm({...form, insuranceExpiry: e.target.value})}
                  className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-sm focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                />
              </div>

              {/* License Expiry */}
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-2">تاريخ انتهاء الرخصة</label>
                <input
                  type="date"
                  value={form.licenseExpiry}
                  onChange={e => setForm({...form, licenseExpiry: e.target.value})}
                  className="w-full p-3 min-h-[48px] rounded-xl border border-gray-200 text-sm focus:border-[#0052CC] focus:ring-1 focus:ring-[#0052CC] outline-none"
                />
              </div>

              {/* Submit */}
              <button
                type="submit"
                className="w-full py-3.5 min-h-[48px] rounded-xl bg-[#0052CC] hover:bg-[#003d99] text-white font-bold text-sm transition-all shadow-lg"
              >
                تسجيل الشاحنة
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
          <input
            type="text"
            placeholder="بحث بالرقم أو اللوحة..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-white border border-gray-200 rounded-xl py-3 pr-10 pl-3 text-sm text-[#0A0A0A] placeholder:text-[#6B7280] focus:outline-none focus:border-[#0052CC] min-h-[48px]"
          />
        </div>
        <button className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl py-3 px-4 text-sm text-[#6B7280] hover:text-[#0A0A0A] transition-colors min-h-[48px]">
          <Filter size={16} />
          تصفية
        </button>
      </div>

      {/* Vehicles List */}
      <div className="space-y-2">
        {filtered.map((v) => (
          <div key={v.id} className="bg-white rounded-xl p-4 border border-gray-200 hover:border-[#0052CC]/30 transition-colors cursor-pointer shadow-sm">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0052CC15] flex items-center justify-center">
                  <Truck size={18} className="text-[#0052CC]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#0A0A0A]">{v.plate}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                      v.status === 'نشطة' ? 'bg-[#34C75915] text-[#34C759]' :
                      v.status === 'صيانة' ? 'bg-[#D9770615] text-[#D97706]' :
                      'bg-[#FF3B3015] text-[#FF3B30]'
                    }`}>
                      {v.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B7280] mt-0.5">{v.type} • {v.id}</p>
                </div>
              </div>
              <div className="text-left">
                <p className="text-[10px] text-[#6B7280]">السائق</p>
                <p className="text-xs font-semibold text-[#0A0A0A]">{v.driver}</p>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-[#6B7280]">
              <span>المسافة: {v.km} كم</span>
              <span className="text-[#0052CC] font-bold cursor-pointer hover:underline">عرض التفاصيل ←</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
