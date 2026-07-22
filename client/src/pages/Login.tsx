import { useState } from 'react'
import { Shield, Truck, Factory, TreePine, Store, Users, Mail, Key, ArrowRight } from 'lucide-react'
import KSALegalWaiverModal from '../components/KSALegalWaiverModal'

interface Role {
  id: string
  label: string
  description: string
  icon: any
  color: string
  path: string
}

const roles: Role[] = [
  { id: 'platform_owner', label: 'مالك المنصة', description: 'إدارة كاملة — يتطلب بريد مؤسسي + OTP', icon: Shield, color: '#0052CC', path: '/admin/platform' },
  { id: 'logistics_subscriber', label: 'مشترك لوجستيات', description: 'إدارة الشحنات والأسطول والنقل', icon: Truck, color: '#059669', path: '/subscriber' },
  { id: 'factory_subscriber', label: 'مشترك مصانع', description: 'إدارة الإنتاج والمواد والجودة', icon: Factory, color: '#D97706', path: '/subscriber' },
  { id: 'farm_subscriber', label: 'مشترك مزارع', description: 'إدارة المحاصيل والري والحصاد', icon: TreePine, color: '#34C759', path: '/subscriber' },
  { id: 'store_subscriber', label: 'مشترك متاجر', description: 'إدارة المبيعات والمخزون والفروع', icon: Store, color: '#7C3AED', path: '/subscriber' },
  { id: 'employee', label: 'موظف', description: 'الوصول حسب الصلاحيات المعيّنة', icon: Users, color: '#6B7280', path: '/' },
]

interface LoginProps {
  onLogin: (role: string, path: string) => void
}

export default function Login({ onLogin }: LoginProps) {
  const [selectedRole, setSelectedRole] = useState<string | null>(null)
  const [showLegal, setShowLegal] = useState(false)
  const [legalAccepted, setLegalAccepted] = useState(false)
  
  // Owner auth flow
  const [ownerStep, setOwnerStep] = useState<'email' | 'otp' | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [authError, setAuthError] = useState('')

  const handleRoleSelect = (roleId: string) => {
    setSelectedRole(roleId)
    setAuthError('')
    if (roleId === 'platform_owner') {
      setOwnerStep('email')
    } else {
      setOwnerStep(null)
    }
  }

  const handleOwnerEmailSubmit = async () => {
    if (!email.trim() || !password.trim()) {
      setAuthError('البريد وكلمة المرور مطلوبان')
      return
    }
    setAuthError('')
    
    try {
      const res = await fetch('/api/v1/admin/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      })
      if (res.ok) {
        setOwnerStep('otp')
        setOtpSent(true)
      } else {
        const data = await res.json().catch(() => ({}))
        setAuthError(data.detail || 'فشل إرسال رمز التحقق')
      }
    } catch (e) {
      setAuthError('خطأ في الاتصال بالخادم')
    }
  }

  const handleOtpVerify = async () => {
    if (!otp.trim() || otp.length < 4) {
      setAuthError('أدخل رمز التحقق المكون من 6 أرقام')
      return
    }
    setAuthError('')

    try {
      const res = await fetch('/api/v1/admin/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: otp })
      })
      if (res.ok) {
        const data = await res.json()
        localStorage.setItem('hrb_token', data.access_token)
        if (!legalAccepted) {
          setShowLegal(true)
        } else {
          onLogin('platform_owner', '/admin/platform')
        }
      } else {
        const data = await res.json().catch(() => ({}))
        setAuthError(data.detail || 'رمز التحقق غير صحيح أو منتهي الصلاحية')
      }
    } catch (e) {
      setAuthError('خطأ في الاتصال بالخادم')
    }
  }

  const handleLoginClick = () => {
    if (!selectedRole) return
    if (selectedRole === 'platform_owner') return // handled by owner flow
    if (!legalAccepted) {
      setShowLegal(true)
      return
    }
    const role = roles.find(r => r.id === selectedRole)
    if (role) onLogin(role.id, role.path)
  }

  const handleLegalAccept = () => {
    setLegalAccepted(true)
    setShowLegal(false)
    const role = roles.find(r => r.id === selectedRole)
    if (role) onLogin(role.id, role.path)
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: '#F8FAFC' }}>
      <div className="w-full max-w-md space-y-5" dir="rtl">
        {/* Logo */}
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center mb-3" style={{ background: '#0052CC' }}>
            <span className="text-white text-2xl font-black">H</span>
          </div>
          <h1 className="text-2xl font-black" style={{ color: '#0A0A0A' }}>HRB ENGINE</h1>
          <p className="text-sm mt-1" style={{ color: '#6B7280' }}>منصة إدارة العمليات المؤسسية</p>
        </div>

        {/* Owner Auth Flow */}
        {ownerStep === 'email' && (
          <div className="space-y-3 p-4 bg-white rounded-2xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Shield size={18} className="text-[#0052CC]" />
              <h3 className="text-sm font-bold text-[#0A0A0A]">تسجيل دخول مالك المنصة</h3>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1">البريد المؤسسي الرسمي</label>
              <div className="relative">
                <Mail size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@company.sa"
                  className="w-full pr-10 pl-4 py-3 min-h-[48px] border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#0052CC] outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1">كلمة المرور</label>
              <div className="relative">
                <Key size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-10 pl-4 py-3 min-h-[48px] border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#0052CC] outline-none"
                />
              </div>
            </div>
            {authError && <p className="text-[11px] text-[#FF3B30] font-semibold">{authError}</p>}
            <button
              onClick={handleOwnerEmailSubmit}
              className="w-full py-3.5 min-h-[48px] bg-[#0052CC] hover:bg-[#003d99] text-white font-bold rounded-xl shadow-lg transition-all text-sm flex items-center justify-center gap-2"
            >
              إرسال رمز التحقق <ArrowRight size={16} />
            </button>
            <button
              onClick={() => { setOwnerStep(null); setSelectedRole(null) }}
              className="w-full py-2 text-xs text-[#6B7280] font-semibold"
            >
              ← العودة لاختيار الدور
            </button>
          </div>
        )}

        {ownerStep === 'otp' && (
          <div className="space-y-3 p-4 bg-white rounded-2xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Shield size={18} className="text-[#0052CC]" />
              <h3 className="text-sm font-bold text-[#0A0A0A]">التحقق بخطوتين</h3>
            </div>
            {otpSent && (
              <div className="p-3 bg-[#34C75910] border border-[#34C759] rounded-xl">
                <p className="text-[11px] text-[#34C759] font-bold">✓ تم إرسال رمز التحقق إلى: {email}</p>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1">رمز التحقق (OTP)</label>
              <input
                type="text"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="أدخل الرمز المكون من 6 أرقام"
                maxLength={6}
                className="w-full py-3 px-4 min-h-[48px] border border-gray-200 rounded-xl text-center text-lg font-mono tracking-widest focus:ring-2 focus:ring-[#0052CC] outline-none"
              />
            </div>
            {authError && <p className="text-[11px] text-[#FF3B30] font-semibold">{authError}</p>}
            <button
              onClick={handleOtpVerify}
              className="w-full py-3.5 min-h-[48px] bg-[#0052CC] hover:bg-[#003d99] text-white font-bold rounded-xl shadow-lg transition-all text-sm"
            >
              تأكيد والدخول
            </button>
            <button
              onClick={() => setOwnerStep('email')}
              className="w-full py-2 text-xs text-[#6B7280] font-semibold"
            >
              ← إعادة إرسال الرمز
            </button>
          </div>
        )}

        {/* Role Selection (hidden when owner auth is active) */}
        {!ownerStep && (
          <>
            <div className="space-y-2">
              <p className="text-sm font-bold text-center" style={{ color: '#0A0A0A' }}>اختر دورك للدخول</p>
              <p className="text-xs text-center" style={{ color: '#6B7280' }}>بيئة Staging — للاختبار التجريبي</p>
            </div>

            <div className="space-y-2">
              {roles.map((role) => (
                <button
                  key={role.id}
                  onClick={() => handleRoleSelect(role.id)}
                  className={`w-full p-4 min-h-[48px] rounded-xl border-2 transition-all text-right flex items-center gap-3 ${
                    selectedRole === role.id ? 'ring-2' : ''
                  }`}
                  style={{
                    borderColor: selectedRole === role.id ? role.color : '#E5E7EB',
                    background: selectedRole === role.id ? role.color + '08' : '#FFFFFF',
                  }}
                >
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: role.color + '15', color: role.color }}>
                    <role.icon className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-bold" style={{ color: '#0A0A0A' }}>{role.label}</p>
                    <p className="text-xs" style={{ color: '#6B7280' }}>{role.description}</p>
                  </div>
                </button>
              ))}
            </div>

            {/* KSA Legal Waiver Modal */}
            {showLegal && (
              <KSALegalWaiverModal open={showLegal} onAccept={handleLegalAccept} onClose={() => setShowLegal(false)} />
            )}

            {/* Login Button (for non-owner roles) */}
            {!showLegal && selectedRole && selectedRole !== 'platform_owner' && (
              <button
                onClick={handleLoginClick}
                className="w-full py-3.5 min-h-[48px] rounded-xl text-white font-bold text-sm transition-all shadow-lg"
                style={{ background: '#0052CC' }}
              >
                {legalAccepted ? 'دخول' : 'متابعة → الإقرار القانوني'}
              </button>
            )}
          </>
        )}

        {/* Compliance Status */}
        <div className="flex items-center justify-center gap-2">
          <span className="px-2 py-1 bg-[#D9770620] text-[#D97706] text-[10px] font-bold rounded-full">Staging — بيئة اختبارية</span>
        </div>

        <p className="text-xs text-center" style={{ color: '#9CA3AF' }}>
          v5.2.0 • Staging Environment • جميع الحقول قابلة للتعبئة
        </p>
      </div>
    </div>
  )
}
