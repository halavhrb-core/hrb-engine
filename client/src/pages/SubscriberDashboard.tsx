import { useState } from 'react'
import { Truck, Package, MapPin, Bell, BarChart3, Shield, Users } from 'lucide-react'
import { ActionButton } from '../components/Tooltip'
import { Link } from 'react-router-dom'
import ActivationForm from '../components/ActivationForm'

interface SubscriberModule {
  id: string
  name: string
  icon: any
  path: string
  status: 'active' | 'available' | 'coming_soon'
  description: string
  benefit: string
  activationType?: 'client' | 'vehicle' | 'driver' | 'device' | 'warehouse' | 'camera'
}

const modules: SubscriberModule[] = [
  { id: 'logistics', name: 'اللوجستيات والنقل', icon: Truck, path: '/logistics/shipments', status: 'active', description: 'إدارة الشحنات والرحلات والأسطول', benefit: 'تتبع لحظي وتوفير 30% من تكاليف النقل', activationType: 'vehicle' },
  { id: 'inventory', name: 'المخزون والجرد', icon: Package, path: '/inventory', status: 'active', description: 'جرد لحظي وتنبيهات نقص', benefit: 'منع فقد البضائع واكتشاف الراكد تلقائياً', activationType: 'warehouse' },
  { id: 'locations', name: 'المواقع والمنشآت', icon: MapPin, path: '/locations', status: 'active', description: 'إدارة المصانع والمزارع والمستودعات', benefit: 'رؤية شاملة لجميع منشآتك على الخريطة', activationType: 'warehouse' },
  { id: 'monitoring', name: 'المراقبة وIoT', icon: Shield, path: '/monitoring', status: 'active', description: 'حساسات وكاميرات وأجهزة تتبع', benefit: 'اكتشاف المشاكل قبل حدوثها', activationType: 'device' },
  { id: 'alerts', name: 'التنبيهات الذكية', icon: Bell, path: '/alerts', status: 'active', description: 'تنبيهات فورية عبر المنصة وواتساب', benefit: 'لن تفوتك أي مشكلة حرجة' },
  { id: 'analytics', name: 'التحليلات والتقارير', icon: BarChart3, path: '/analytics', status: 'active', description: 'تقارير أداء وتحليلات ذكية', benefit: 'قرارات مبنية على بيانات حقيقية' },
  { id: 'hr', name: 'الموارد البشرية', icon: Users, path: '/hr', status: 'available', description: 'إدارة الموظفين والرواتب', benefit: 'أتمتة العمليات الإدارية' },
  { id: 'accounting', name: 'المحاسبة والمالية', icon: BarChart3, path: '/accounting', status: 'available', description: 'دفاتر محاسبية وفواتير إلكترونية', benefit: 'امتثال تلقائي لمتطلبات ZATCA' },
]

export default function SubscriberDashboard() {
  const activeModules = modules.filter(m => m.status === 'active')
  const availableModules = modules.filter(m => m.status === 'available')
  const [activationForm, setActivationForm] = useState<'client' | 'vehicle' | 'driver' | 'device' | 'warehouse' | 'camera' | null>(null)

  return (
    <div className="space-y-4">
      {/* Welcome */}
      <div className="card p-4">
        <h1 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>مرحباً بك في HRB ENGINE</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--color-text-secondary)' }}>اختر الوحدة التي تريد العمل عليها أو أضف أصولاً جديدة</p>
      </div>

      {/* Quick Add Actions */}
      <div className="card p-4">
        <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-text)' }}>إضافة سريعة</h3>
        <div className="flex flex-wrap gap-2">
          <ActionButton 
            label="إضافة عميل" 
            tooltip="تسجيل عميل جديد بالسجل التجاري"
            benefit="يفتح نموذج تسجيل كامل"
            variant="primary"
            onClick={() => setActivationForm('client')}
          />
          <ActionButton 
            label="تسجيل مركبة" 
            tooltip="إضافة مركبة جديدة"
            benefit="ربط مباشر بنظام التتبع"
            variant="primary"
            onClick={() => setActivationForm('vehicle')}
          />
          <ActionButton 
            label="تسجيل سائق" 
            tooltip="إضافة سائق جديد"
            benefit="ربط بالمركبات والرحلات"
            variant="success"
            onClick={() => setActivationForm('driver')}
          />
          <ActionButton 
            label="ربط جهاز" 
            tooltip="إضافة حساس أو GPS"
            benefit="مراقبة لحظية"
            variant="success"
            onClick={() => setActivationForm('device')}
          />
          <ActionButton 
            label="تسجيل موقع" 
            tooltip="إضافة مستودع أو فرع"
            benefit="يظهر على الخريطة فوراً"
            variant="outline"
            onClick={() => setActivationForm('warehouse')}
          />
        </div>
      </div>

      {/* Activation Form Modal */}
      {activationForm && (
        <ActivationForm
          type={activationForm}
          onComplete={() => setActivationForm(null)}
          onCancel={() => setActivationForm(null)}
        />
      )}

      {/* Active Modules */}
      <div>
        <h2 className="text-sm font-bold mb-2 px-1" style={{ color: 'var(--color-text)' }}>الوحدات المفعّلة</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {activeModules.map((m) => (
            <Link key={m.id} to={m.path} className="card p-4 hover:ring-2 hover:ring-[#0052CC] transition-all">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: '#0052CC15', color: '#0052CC' }}>
                  <m.icon className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>{m.name}</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>{m.description}</p>
                  <p className="text-xs mt-1 font-semibold" style={{ color: '#34C759' }}>✓ {m.benefit}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Available Modules */}
      <div>
        <h2 className="text-sm font-bold mb-2 px-1" style={{ color: 'var(--color-text)' }}>وحدات متاحة للتفعيل</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {availableModules.map((m) => (
            <div key={m.id} className="card p-4 opacity-70">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: '#6B728015', color: '#6B7280' }}>
                  <m.icon className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>{m.name}</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>{m.description}</p>
                  <ActionButton 
                    label="طلب تفعيل" 
                    tooltip={`تفعيل وحدة ${m.name} لحسابك`}
                    benefit={m.benefit}
                    variant="outline"
                    onClick={() => setActivationForm('client')}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Stats */}
      <div className="card p-4">
        <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-text)' }}>ملخص سريع</h3>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-xl font-bold" style={{ color: '#0052CC' }}>12</p>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>شحنة نشطة</p>
          </div>
          <div>
            <p className="text-xl font-bold" style={{ color: '#34C759' }}>8</p>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>مركبة متصلة</p>
          </div>
          <div>
            <p className="text-xl font-bold" style={{ color: '#FF3B30' }}>2</p>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>تنبيه حرج</p>
          </div>
        </div>
      </div>


    </div>
  )
}
