import { Shield, Building2, Users, Cpu, Bell, Plug } from 'lucide-react'
import { ActionButton } from '../../components/Tooltip'
import OnboardingWizard from '../../components/OnboardingWizard'
import SystemHealth from '../../components/SystemHealth'
import ActivationForm from '../../components/ActivationForm'
import { useState } from 'react'

const stats = [
  { label: 'المستأجرون', value: '1', icon: Building2, color: '#0052CC' },
  { label: 'المستخدمون', value: '5', icon: Users, color: '#7C3AED' },
  { label: 'المواقع', value: '6', icon: Building2, color: '#059669' },
  { label: 'الأجهزة', value: '4', icon: Cpu, color: '#D97706' },
  { label: 'التنبيهات النشطة', value: '2', icon: Bell, color: '#FF3B30' },
  { label: 'التكاملات المتصلة', value: '1/10', icon: Plug, color: '#34C759' },
]

const tenants = [
  { id: 'demo-001', name: 'HRB DEMO TENANT', company: 'برق غيث اللوجستية', status: 'active', plan: 'Enterprise', users: 5, locations: 6 },
]

export default function PlatformOwner() {
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [showSystemHealth, setShowSystemHealth] = useState(false)
  const [activationForm, setActivationForm] = useState<'client' | 'vehicle' | 'driver' | 'device' | 'warehouse' | 'camera' | null>(null)

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className="w-6 h-6" style={{ color: '#0052CC' }} />
          <h1 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>لوحة مالك المنصة</h1>
        </div>
        <span className="px-2 py-1 rounded-lg text-xs font-semibold" style={{ background: '#34C75920', color: '#34C759' }}>
          Staging
        </span>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="card p-4 flex flex-col items-center gap-2">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: s.color + '15', color: s.color }}>
              <s.icon className="w-5 h-5" />
            </div>
            <span className="text-xl font-bold" style={{ color: 'var(--color-text)' }}>{s.value}</span>
            <span className="text-xs text-center" style={{ color: 'var(--color-text-secondary)' }}>{s.label}</span>
          </div>
        ))}
      </div>

      {/* Quick Actions — ALL FUNCTIONAL */}
      <div className="card p-4">
        <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-text)' }}>إجراءات سريعة</h3>
        <div className="flex flex-wrap gap-2">
          <ActionButton 
            label="إضافة عميل" 
            tooltip="تسجيل عميل جديد بالسجل التجاري والهوية"
            benefit="يفتح نموذج تسجيل كامل قابل للتعبئة"
            variant="primary"
            onClick={() => setActivationForm('client')}
          />
          <ActionButton 
            label="تسجيل مركبة" 
            tooltip="إضافة مركبة جديدة بالاستمارة واللوحة"
            benefit="ربط مباشر بنظام التتبع GPS"
            variant="primary"
            onClick={() => setActivationForm('vehicle')}
          />
          <ActionButton 
            label="تسجيل سائق" 
            tooltip="إضافة سائق برقم الهوية والرخصة"
            benefit="ربط بالمركبات والرحلات"
            variant="primary"
            onClick={() => setActivationForm('driver')}
          />
          <ActionButton 
            label="ربط جهاز IoT" 
            tooltip="إضافة حساس أو GPS أو كاميرا"
            benefit="مراقبة لحظية للأصول"
            variant="success"
            onClick={() => setActivationForm('device')}
          />
          <ActionButton 
            label="تسجيل مستودع" 
            tooltip="إضافة موقع جديد (مستودع/مصنع/مزرعة)"
            benefit="يظهر على الخريطة فوراً"
            variant="success"
            onClick={() => setActivationForm('warehouse')}
          />
          <ActionButton 
            label="ربط كاميرا" 
            tooltip="إضافة كاميرا CCTV/ANPR/Dashcam"
            benefit="مراقبة مباشرة بالبث الحي"
            variant="success"
            onClick={() => setActivationForm('camera')}
          />
          <ActionButton 
            label="معالج الانضمام" 
            tooltip="تشغيل معالج انضمام العميل (16 خطوة)"
            benefit="إعداد كامل خطوة بخطوة"
            variant="outline"
            onClick={() => setShowOnboarding(true)}
          />
          <ActionButton 
            label="فحص النظام" 
            tooltip="تشغيل فحص صحة شامل لجميع الخدمات"
            benefit="التأكد من جاهزية المنصة للإطلاق"
            variant="outline"
            onClick={() => setShowSystemHealth(!showSystemHealth)}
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

      {/* System Health Panel */}
      {showSystemHealth && <SystemHealth />}

      {/* Onboarding */}
      {showOnboarding && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>معالج انضمام العميل</h3>
            <button onClick={() => setShowOnboarding(false)} className="text-xs font-bold" style={{ color: '#FF3B30' }}>إغلاق ✕</button>
          </div>
          <OnboardingWizard />
        </div>
      )}

      {/* Tenants Table */}
      <div className="card">
        <div className="p-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
          <h3 className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>المستأجرون</h3>
        </div>
        {tenants.map((t) => (
          <div key={t.id} className="p-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{t.company}</p>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{t.name} • {t.plan}</p>
            </div>
            <div className="text-left">
              <span className="px-2 py-1 rounded text-xs font-semibold" style={{ background: '#34C75920', color: '#34C759' }}>
                {t.status === 'active' ? 'نشط' : 'معطل'}
              </span>
              <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>{t.users} مستخدم • {t.locations} موقع</p>
            </div>
          </div>
        ))}
      </div>

      {/* Demo Data Notice */}
      <div className="p-3 rounded-xl" style={{ background: '#D9770620', border: '1px solid #D97706' }}>
        <p className="text-xs font-semibold" style={{ color: '#D97706' }}>⚠️ بيئة Staging — جميع البيانات المعروضة تجريبية (Demo Data)</p>
        <p className="text-xs mt-1" style={{ color: '#92400E' }}>لن تُنقل إلى Production. سيتم تسجيل العملاء الحقيقيين بعد التعاقد.</p>
      </div>
    </div>
  )
}
