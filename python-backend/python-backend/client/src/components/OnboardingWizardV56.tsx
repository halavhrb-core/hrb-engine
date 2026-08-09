import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { 
  Sparkles, ShoppingBag, Truck, Building2, 
  ArrowLeft, ArrowRight, Package, DollarSign, 
  Users, Check, Loader2 
} from 'lucide-react'
import api from '../lib/api'

// Template definitions
const templates = [
  { 
    id: 'perfumes_oud', 
    icon: Sparkles, 
    label: 'العطور والمخورات', 
    labelEn: 'Perfumes, Oud & Scents',
    color: '#8B5CF6',
    description: 'قالب متخصص لمحلات العطور والبخور والعود',
    fields: { category: 'perfumes', defaultUnit: 'ml', taxRate: 15 }
  },
  { 
    id: 'retail_supermarket', 
    icon: ShoppingBag, 
    label: 'التجزئة والمحلات', 
    labelEn: 'Retail & Supermarkets',
    color: '#10B981',
    description: 'قالب لمحلات التجزئة والسوبرماركت والبقالات',
    fields: { category: 'retail', defaultUnit: 'piece', taxRate: 15 }
  },
  { 
    id: 'logistics_fleet', 
    icon: Truck, 
    label: 'اللوجستية والأسطول', 
    labelEn: 'Logistics, Cargo & Fleet',
    color: '#3B82F6',
    description: 'قالب لشركات النقل والشحن وإدارة الأسطول',
    fields: { category: 'logistics', defaultUnit: 'shipment', taxRate: 15 }
  },
  { 
    id: 'general_commercial', 
    icon: Building2, 
    label: 'المؤسسات العامة', 
    labelEn: 'General Commercial Enterprise',
    color: '#F59E0B',
    description: 'قالب عام للمؤسسات والشركات التجارية',
    fields: { category: 'general', defaultUnit: 'piece', taxRate: 15 }
  },
]

// Onboarding steps after template selection
const steps = [
  { id: 'template', label: 'اختيار القالب', icon: Package },
  { id: 'business', label: 'بيانات المنشأة', icon: Building2 },
  { id: 'inventory', label: 'المخزون الأولي', icon: Package },
  { id: 'pricing', label: 'التسعير والضرائب', icon: DollarSign },
  { id: 'customers', label: 'العملاء', icon: Users },
]

interface InventoryItem {
  name: string
  sku: string
  quantity: number
  cost_price: number
  sell_price: number
}

interface CustomerEntry {
  name: string
  phone: string
  email: string
  company: string
}

export default function OnboardingWizardV56() {
  const navigate = useNavigate()
  const [currentStep, setCurrentStep] = useState(0)
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Business form
  const [businessName, setBusinessName] = useState('')
  const [businessNameEn, setBusinessNameEn] = useState('')
  const [commercialReg, setCommercialReg] = useState('')
  const [taxNumber, setTaxNumber] = useState('')
  const [city, setCity] = useState('')

  // Inventory
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([
    { name: '', sku: '', quantity: 0, cost_price: 0, sell_price: 0 }
  ])

  // Customers
  const [customers, setCustomers] = useState<CustomerEntry[]>([
    { name: '', phone: '', email: '', company: '' }
  ])

  // Tax
  const [taxRate, setTaxRate] = useState(15)
  const [includeVat, setIncludeVat] = useState(true)

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplate(templateId)
    setCurrentStep(1)
  }

  const handleBusinessSubmit = async () => {
    if (!businessName.trim()) {
      setError('يرجى إدخال اسم المنشأة')
      return
    }
    setLoading(true)
    setError('')
    try {
      await api.post('/dashboard/onboarding/start', {
        template: selectedTemplate,
        business_name: businessName,
        business_name_en: businessNameEn,
        commercial_registration: commercialReg,
        tax_number: taxNumber,
        city: city,
      })
      setCurrentStep(2)
    } catch (e: any) {
      setError(e.response?.data?.detail || 'حدث خطأ في الاتصال')
    } finally {
      setLoading(false)
    }
  }

  const handleInventorySubmit = async () => {
    const validItems = inventoryItems.filter(i => i.name.trim())
    if (validItems.length === 0) {
      setError('يرجى إضافة عنصر واحد على الأقل')
      return
    }
    setLoading(true)
    setError('')
    try {
      await api.post('/dashboard/onboarding/inventory', validItems.map(i => ({
        ...i,
        unit: templates.find(t => t.id === selectedTemplate)?.fields.defaultUnit || 'piece',
        tax_rate: taxRate,
      })))
      setCurrentStep(3)
    } catch (e: any) {
      setError(e.response?.data?.detail || 'حدث خطأ في حفظ المخزون')
    } finally {
      setLoading(false)
    }
  }

  const handlePricingSubmit = () => {
    setCurrentStep(4)
  }

  const handleCustomersSubmit = async () => {
    const validCustomers = customers.filter(c => c.name.trim())
    setLoading(true)
    setError('')
    try {
      if (validCustomers.length > 0) {
        await api.post('/dashboard/onboarding/customers', validCustomers)
      }
      await api.post('/dashboard/onboarding/complete')
      navigate('/dashboard')
    } catch (e: any) {
      setError(e.response?.data?.detail || 'حدث خطأ')
    } finally {
      setLoading(false)
    }
  }

  const addInventoryRow = () => {
    setInventoryItems([...inventoryItems, { name: '', sku: '', quantity: 0, cost_price: 0, sell_price: 0 }])
  }

  const addCustomerRow = () => {
    setCustomers([...customers, { name: '', phone: '', email: '', company: '' }])
  }

  const updateInventory = (idx: number, field: keyof InventoryItem, value: any) => {
    const updated = [...inventoryItems]
    updated[idx] = { ...updated[idx], [field]: value }
    setInventoryItems(updated)
  }

  const updateCustomer = (idx: number, field: keyof CustomerEntry, value: string) => {
    const updated = [...customers]
    updated[idx] = { ...updated[idx], [field]: value }
    setCustomers(updated)
  }

  return (
    <div className="min-h-screen bg-[#0f172a] flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        {/* Progress Bar */}
        <div className="flex items-center justify-between mb-6 px-2">
          {steps.map((step, idx) => (
            <div key={step.id} className="flex items-center">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                idx <= currentStep ? 'bg-blue-600 text-white' : 'bg-[#1e293b] text-gray-500'
              }`}>
                {idx < currentStep ? <Check size={14} /> : idx + 1}
              </div>
              {idx < steps.length - 1 && (
                <div className={`w-8 sm:w-16 h-0.5 mx-1 ${idx < currentStep ? 'bg-blue-600' : 'bg-[#334155]'}`} />
              )}
            </div>
          ))}
        </div>

        <div className="bg-[#1e293b] rounded-2xl border border-[#334155] p-6">
          {/* Step 0: Template Selection */}
          {currentStep === 0 && (
            <div className="space-y-4">
              <div className="text-center mb-6">
                <h2 className="text-xl font-bold text-white">اختر نوع نشاطك التجاري</h2>
                <p className="text-sm text-gray-400 mt-1">سيتم تخصيص المنصة بناءً على اختيارك</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => handleTemplateSelect(t.id)}
                    className={`p-4 rounded-xl border-2 text-right transition-all hover:scale-[1.02] ${
                      selectedTemplate === t.id 
                        ? 'border-blue-500 bg-blue-500/10' 
                        : 'border-[#334155] hover:border-[#475569]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center" style={{ background: t.color + '20' }}>
                        <t.icon size={24} style={{ color: t.color }} />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-white">{t.label}</p>
                        <p className="text-[11px] text-gray-400">{t.labelEn}</p>
                        <p className="text-[10px] text-gray-500 mt-1">{t.description}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 1: Business Info */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-white">بيانات المنشأة</h2>
              <p className="text-sm text-gray-400">هذه البيانات ستُحفظ مباشرة في قاعدة البيانات</p>
              {error && <p className="text-xs text-red-400 bg-red-400/10 p-2 rounded-lg">{error}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">اسم المنشأة *</label>
                  <input value={businessName} onChange={e => setBusinessName(e.target.value)}
                    className="w-full bg-[#0f172a] border border-[#334155] rounded-lg py-2.5 px-3 text-sm text-white focus:border-blue-500 outline-none" placeholder="شركة برق غيث" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">الاسم بالإنجليزية</label>
                  <input value={businessNameEn} onChange={e => setBusinessNameEn(e.target.value)}
                    className="w-full bg-[#0f172a] border border-[#334155] rounded-lg py-2.5 px-3 text-sm text-white focus:border-blue-500 outline-none" placeholder="Burg Logistics" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">السجل التجاري</label>
                  <input value={commercialReg} onChange={e => setCommercialReg(e.target.value)}
                    className="w-full bg-[#0f172a] border border-[#334155] rounded-lg py-2.5 px-3 text-sm text-white focus:border-blue-500 outline-none" placeholder="1010XXXXXX" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">الرقم الضريبي</label>
                  <input value={taxNumber} onChange={e => setTaxNumber(e.target.value)}
                    className="w-full bg-[#0f172a] border border-[#334155] rounded-lg py-2.5 px-3 text-sm text-white focus:border-blue-500 outline-none" placeholder="3XXXXXXXXXX0003" />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-gray-400 mb-1 block">المدينة</label>
                  <input value={city} onChange={e => setCity(e.target.value)}
                    className="w-full bg-[#0f172a] border border-[#334155] rounded-lg py-2.5 px-3 text-sm text-white focus:border-blue-500 outline-none" placeholder="الرياض" />
                </div>
              </div>
              <div className="flex justify-between pt-2">
                <button onClick={() => setCurrentStep(0)} className="flex items-center gap-1 text-sm text-gray-400 hover:text-white">
                  <ArrowRight size={14} /> السابق
                </button>
                <button onClick={handleBusinessSubmit} disabled={loading}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg py-2.5 px-5 text-sm font-medium disabled:opacity-50">
                  {loading ? <Loader2 size={14} className="animate-spin" /> : null}
                  حفظ والتالي <ArrowLeft size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Inventory */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-white">إضافة المخزون الأولي</h2>
              <p className="text-sm text-gray-400">أضف منتجاتك أو خدماتك — ستُحفظ مباشرة</p>
              {error && <p className="text-xs text-red-400 bg-red-400/10 p-2 rounded-lg">{error}</p>}
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {inventoryItems.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-5 gap-2 p-2 bg-[#0f172a] rounded-lg">
                    <input value={item.name} onChange={e => updateInventory(idx, 'name', e.target.value)}
                      placeholder="اسم المنتج" className="col-span-2 bg-transparent border border-[#334155] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500" />
                    <input value={item.sku} onChange={e => updateInventory(idx, 'sku', e.target.value)}
                      placeholder="SKU" className="bg-transparent border border-[#334155] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500" />
                    <input type="number" value={item.quantity || ''} onChange={e => updateInventory(idx, 'quantity', +e.target.value)}
                      placeholder="الكمية" className="bg-transparent border border-[#334155] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500" />
                    <input type="number" value={item.sell_price || ''} onChange={e => updateInventory(idx, 'sell_price', +e.target.value)}
                      placeholder="السعر" className="bg-transparent border border-[#334155] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500" />
                  </div>
                ))}
              </div>
              <button onClick={addInventoryRow} className="text-xs text-blue-400 hover:text-blue-300">+ إضافة صف جديد</button>
              <div className="flex justify-between pt-2">
                <button onClick={() => setCurrentStep(1)} className="flex items-center gap-1 text-sm text-gray-400 hover:text-white">
                  <ArrowRight size={14} /> السابق
                </button>
                <button onClick={handleInventorySubmit} disabled={loading}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg py-2.5 px-5 text-sm font-medium disabled:opacity-50">
                  {loading ? <Loader2 size={14} className="animate-spin" /> : null}
                  حفظ والتالي <ArrowLeft size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Pricing & Tax */}
          {currentStep === 3 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-white">التسعير والضرائب</h2>
              <p className="text-sm text-gray-400">إعدادات ضريبة القيمة المضافة</p>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">نسبة ضريبة القيمة المضافة (%)</label>
                  <input type="number" value={taxRate} onChange={e => setTaxRate(+e.target.value)}
                    className="w-full bg-[#0f172a] border border-[#334155] rounded-lg py-2.5 px-3 text-sm text-white focus:border-blue-500 outline-none" />
                </div>
                <div className="flex items-center gap-3 p-3 bg-[#0f172a] rounded-lg">
                  <input type="checkbox" checked={includeVat} onChange={e => setIncludeVat(e.target.checked)}
                    className="w-4 h-4 rounded" />
                  <label className="text-sm text-white">الأسعار شاملة الضريبة</label>
                </div>
                <div className="p-3 bg-green-500/10 border border-green-500/30 rounded-lg">
                  <p className="text-xs text-green-400">✓ متوافق مع متطلبات هيئة الزكاة والضريبة والجمارك (ZATCA)</p>
                </div>
              </div>
              <div className="flex justify-between pt-2">
                <button onClick={() => setCurrentStep(2)} className="flex items-center gap-1 text-sm text-gray-400 hover:text-white">
                  <ArrowRight size={14} /> السابق
                </button>
                <button onClick={handlePricingSubmit}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg py-2.5 px-5 text-sm font-medium">
                  التالي <ArrowLeft size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Customers */}
          {currentStep === 4 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-white">إضافة العملاء</h2>
              <p className="text-sm text-gray-400">أضف عملاءك الحاليين (اختياري)</p>
              {error && <p className="text-xs text-red-400 bg-red-400/10 p-2 rounded-lg">{error}</p>}
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {customers.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-4 gap-2 p-2 bg-[#0f172a] rounded-lg">
                    <input value={c.name} onChange={e => updateCustomer(idx, 'name', e.target.value)}
                      placeholder="الاسم" className="bg-transparent border border-[#334155] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500" />
                    <input value={c.phone} onChange={e => updateCustomer(idx, 'phone', e.target.value)}
                      placeholder="الجوال" className="bg-transparent border border-[#334155] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500" />
                    <input value={c.email} onChange={e => updateCustomer(idx, 'email', e.target.value)}
                      placeholder="البريد" className="bg-transparent border border-[#334155] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500" />
                    <input value={c.company} onChange={e => updateCustomer(idx, 'company', e.target.value)}
                      placeholder="الشركة" className="bg-transparent border border-[#334155] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500" />
                  </div>
                ))}
              </div>
              <button onClick={addCustomerRow} className="text-xs text-blue-400 hover:text-blue-300">+ إضافة عميل</button>
              <div className="flex justify-between pt-2">
                <button onClick={() => setCurrentStep(3)} className="flex items-center gap-1 text-sm text-gray-400 hover:text-white">
                  <ArrowRight size={14} /> السابق
                </button>
                <button onClick={handleCustomersSubmit} disabled={loading}
                  className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white rounded-lg py-2.5 px-5 text-sm font-medium disabled:opacity-50">
                  {loading ? <Loader2 size={14} className="animate-spin" /> : null}
                  إكمال التفعيل <Check size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
