import { useState, useRef, useEffect, useCallback } from 'react'
import { Shield, Mail, Key, ArrowRight, ArrowLeft, User, Phone, Building2, CheckCircle2, XCircle, Loader2, Eye, EyeOff, AlertTriangle } from 'lucide-react'
import KSALegalWaiverModal from '../components/KSALegalWaiverModal'
import { publicAuthError, resetStartSchema, resetVerifySchema, safeEntryRedirect } from '../lib/authEntry'

interface LoginProps {
  onLogin: (role: string, path: string) => void
}

type AuthMode = 'login' | 'register' | 'otp-verify' | 'forgot-password'
type RegisterType = null | 'enterprise' | 'individual'

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0
  if (pw.length >= 8) score++
  if (pw.length >= 12) score++
  if (/[A-Z]/.test(pw)) score++
  if (/[0-9]/.test(pw)) score++
  if (/[^A-Za-z0-9]/.test(pw)) score++
  if (score <= 1) return { score: 20, label: 'ضعيفة', color: '#EF4444' }
  if (score === 2) return { score: 40, label: 'مقبولة', color: '#F97316' }
  if (score === 3) return { score: 60, label: 'متوسطة', color: '#EAB308' }
  if (score === 4) return { score: 80, label: 'جيدة', color: '#22C55E' }
  return { score: 100, label: 'قوية جداً', color: '#059669' }
}

export default function Login({ onLogin }: LoginProps) {
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [registerType, setRegisterType] = useState<RegisterType>(null)
  const [showLegal, setShowLegal] = useState(false)
  const [legalAccepted, setLegalAccepted] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showRegPassword, setShowRegPassword] = useState(false)

  const emailRef = useRef<HTMLInputElement>(null)
  const otpRefs = useRef<(HTMLInputElement | null)[]>([])

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [otpSent, setOtpSent] = useState(false)
  const [authError, setAuthError] = useState('')

  const [regEmail, setRegEmail] = useState('')
  const [regPhone, setRegPhone] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [regCompany, setRegCompany] = useState('')
  const [regCR, setRegCR] = useState('')
  const [regResponsible, setRegResponsible] = useState('')
  const [crLoading, setCrLoading] = useState(false)
  const [crFound, setCrFound] = useState<string | null>(null)

  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotSent, setForgotSent] = useState(false)
  const [forgotCode, setForgotCode] = useState('')
  const [forgotPassword, setForgotPassword] = useState('')
  const [forgotPasswordConfirm, setForgotPasswordConfirm] = useState('')
  const [showForgotPassword, setShowForgotPassword] = useState(false)

  useEffect(() => {
    if (authMode === 'login') emailRef.current?.focus()
  }, [authMode])

  const handleKeyEvent = useCallback((e: React.KeyboardEvent) => {
    setCapsLock(e.getModifierState('CapsLock'))
  }, [])

  const validateName = (v: string) => v.trim().split(' ').length >= 2
  const validateEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
  const validatePhone = (v: string) => /^05\d{8}$/.test(v)
  const validatePassword = (v: string) => v.length >= 8
  const validateCR = (v: string) => /^\d{10}$/.test(v)

  const getProgress = () => {
    if (!registerType) return 0
    let total = 4
    let filled = 0
    if (registerType === 'enterprise') total += 2
    if (validateName(regResponsible)) filled++
    if (validateEmail(regEmail)) filled++
    if (validatePhone(regPhone)) filled++
    if (validatePassword(regPassword)) filled++
    if (registerType === 'enterprise') {
      if (regCompany.trim().length > 2) filled++
      if (validateCR(regCR)) filled++
    }
    return Math.round((filled / total) * 100)
  }

  const handleCRChange = (val: string) => {
    const cleaned = val.replace(/\D/g, '').slice(0, 10)
    setRegCR(cleaned)
    setCrFound(null)
    if (cleaned.length === 10) {
      setCrLoading(true)
      fetch(`/api/auth/verify-cr?cr=${cleaned}`)
        .then(r => r.json())
        .then(data => {
          if (data.name) {
            setCrFound(data.name)
            setRegCompany(data.name)
          } else {
            setCrFound('لم يتم التحقق — سيتم التسجيل كمنشأة جديدة')
            setRegCompany(`منشأة ${cleaned}`)
          }
        })
        .catch(() => {
          setCrFound('خطأ في الاتصال — حاول مرة أخرى')
        })
        .finally(() => setCrLoading(false))
    }
  }

  const handleOtpChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return
    const newOtp = [...otp]
    newOtp[index] = value.slice(-1)
    setOtp(newOtp)
    if (value && index < 5) otpRefs.current[index + 1]?.focus()
  }

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) otpRefs.current[index - 1]?.focus()
  }

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    e.preventDefault()
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    const newOtp = [...otp]
    for (let i = 0; i < pasted.length; i++) newOtp[i] = pasted[i]
    setOtp(newOtp)
    otpRefs.current[Math.min(pasted.length, 5)]?.focus()
  }

  /**
   * Owner and staff sign-in.
   *
   * Three defects were fixed here, each of which alone was enough to make a
   * correct password fail:
   *
   * 1. The success test was `data.access_token`. The server does not return one:
   *    `passwordLoginRoutes.ts` answers `{ ok, role, mustChangePassword,
   *    redirectTo }` and sets a signed session cookie, because a token in web
   *    storage is readable by any script on the page. The test could therefore
   *    never pass, so a correct password fell through to the OTP branch and the
   *    user was asked for a code they had not requested — after the server had
   *    already signed them in.
   *
   * 2. The password was read as `document.querySelector('input[type="password"]')`
   *    while a bound `password` state existed. Pressing the reveal button flips the
   *    input to `type="text"`, the selector then matched nothing, and an empty
   *    password was posted. Revealing the password broke sign-in.
   *
   * 3. Permissions defaulted to `['*']` when the response carried none — a
   *    fail-open in the client while the server fails closed. Authority is no
   *    longer written from here at all: useRBAC reads it from `modules.current`,
   *    which computes it from role_permissions for the session's tenant.
   *
   * The server's real error codes are surfaced so a locked account or a throttled
   * source reads as what it is instead of "connection error".
   */
  const handleLogin = async () => {
    if (!email.trim()) { setAuthError('البريد الإلكتروني مطلوب'); return }
    setAuthError('')
    setIsLoading(true)
    try {
      if (password) {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ email, password }),
        })
        const data = await res.json().catch(() => ({}))

        if (res.ok && data.ok) {
          // The session cookie is set. Hand control to the shell, which re-reads
          // auth.me and lets the guards observe the same authority.
          const platformOwner = data.platformOwner === true
          const target = typeof data.redirectTo === 'string'
            ? data.redirectTo
            : platformOwner
              ? '/command'
              : data.role === 'admin'
                ? '/admin'
                : '/dashboard'
          onLogin(platformOwner ? 'platform_owner' : data.role === 'admin' ? 'tenant_admin' : 'user', target)
          return
        }

        if (res.status === 423) {
          const minutes = typeof data.lockoutMinutes === 'number' ? data.lockoutMinutes : 15
          setAuthError(`تم قفل الحساب مؤقتاً بعد محاولات متكررة. أعد المحاولة بعد ${minutes} دقيقة`)
          return
        }
        if (res.status === 429) {
          setAuthError('محاولات كثيرة من هذا الاتصال. أعد المحاولة بعد 10 دقائق')
          return
        }
        if (res.status === 503) {
          setAuthError('قاعدة البيانات غير متاحة حالياً. تعذّر التحقق من الاعتماد')
          return
        }
        if (res.status === 401) {
          setAuthError('البريد الإلكتروني أو كلمة المرور غير صحيحة')
          return
        }
        setAuthError('تعذّر إكمال تسجيل الدخول')
        return
      }

      // Password login is preferred when available, but subscribers can use the
      // explicit OTP request path when they leave the password field empty.
      if (!validateEmail(email)) { setAuthError('أدخل بريداً إلكترونياً صحيحاً'); return }
      const res = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success) {
        setOtpSent(true)
        setAuthMode('otp-verify')
      } else {
        setAuthError(data.error || data.message || 'تعذّر إرسال رمز التحقق')
      }
    } catch {
      setAuthError('خطأ في الاتصال بالخادم')
    }
    finally { setIsLoading(false) }
  }

  const handleOtpVerify = async () => {
    const otpValue = otp.join('')
    if (otpValue.length < 6) { setAuthError('أدخل رمز التحقق المكون من 6 أرقام'); return }
    setAuthError('')
    setIsLoading(true)
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: email || regEmail, code: otpValue }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success) {
        // The server decides both platform ownership and the landing route.
        // The browser must not infer global ownership from role=admin.
        const role = data.user?.role
        const platformOwner = data.user?.isPlatformOwner === true
        const target = typeof data.redirectTo === 'string'
          ? data.redirectTo
          : platformOwner
            ? '/command'
            : role === 'admin'
              ? '/admin'
              : '/dashboard'
        onLogin(platformOwner ? 'platform_owner' : role === 'admin' ? 'tenant_admin' : 'user', target)
      } else {
        setAuthError(data.error || 'رمز التحقق غير صحيح')
      }
    } catch {
      setAuthError('خطأ في الاتصال بالخادم')
    }
    finally { setIsLoading(false) }
  }

  const handleRegister = async () => {
    if (!legalAccepted) { setShowLegal(true); return }
    if (!regResponsible.trim()) { setAuthError('اسم الشخص المسؤول مطلوب'); return }
    if (!regEmail.trim() && !regPhone.trim()) { setAuthError('البريد أو رقم الجوال مطلوب'); return }
    // No self-registration endpoint is mounted in this release. Do not show a
    // fabricated OTP journey or create a shadow account. The public trial stays
    // available without data entry; an account is created only through a verified
    // provider or the approved onboarding flow.
    setAuthError('التجربة العامة متاحة بلا بيانات. سيظهر التسجيل المتحقق عند تفعيل قناة الهوية المعتمدة.')
  }

  const handleSocialLogin = (provider: string) => {
    // Redirect to real OAuth endpoint
    window.location.href = `/api/auth/oauth/${provider}`
  }

  const handleForgotPassword = async () => {
    const validation = resetStartSchema.safeParse({ email: forgotEmail })
    if (!validation.success) {
      setAuthError(validation.error.issues[0]?.message ?? 'أدخل بريداً إلكترونياً صحيحاً')
      return
    }

    setAuthError('')
    setIsLoading(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: validation.data.email }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setAuthError(publicAuthError(data.error, res.status))
        return
      }
      setForgotEmail(validation.data.email)
      setForgotSent(true)
    } catch {
      setAuthError('تعذّر الاتصال بالخادم. حاول مجددًا بعد قليل.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleResetPassword = async () => {
    const validation = resetVerifySchema.safeParse({
      email: forgotEmail,
      code: forgotCode,
      newPassword: forgotPassword,
      confirmPassword: forgotPasswordConfirm,
    })
    if (!validation.success) {
      setAuthError(validation.error.issues[0]?.message ?? 'تحقق من بيانات الاستعادة')
      return
    }

    setAuthError('')
    setIsLoading(true)
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          email: validation.data.email,
          code: validation.data.code,
          newPassword: validation.data.newPassword,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.ok !== true) {
        setAuthError(publicAuthError(data.error, res.status))
        return
      }

      setForgotCode('')
      setForgotPassword('')
      setForgotPasswordConfirm('')
      const platformOwner = data.platformOwner === true
      const target = safeEntryRedirect(data.redirectTo, window.location.origin)
      onLogin(platformOwner ? 'platform_owner' : data.role === 'admin' ? 'tenant_admin' : 'user', target)
    } catch {
      setAuthError('تعذّر الاتصال بالخادم. حاول مجددًا بعد قليل.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleLegalAccept = () => {
    setLegalAccepted(true)
    setShowLegal(false)
    setAuthError('تم حفظ موافقتك داخل الجلسة الحالية. أكمل البيانات أو استمر في التجربة العامة.')
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden" dir="rtl"
      style={{ background: 'linear-gradient(160deg, #f8faff 0%, #eef4ff 40%, #f5f8ff 100%)' }}>
      {/* Decorative blobs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-32 -left-32 w-72 h-72 bg-[#0052FF]/[0.04] rounded-full blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-80 h-80 bg-[#0052FF]/[0.03] rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-[420px] relative z-10">
        <div className="bg-white rounded-3xl shadow-xl shadow-gray-900/[0.04] border border-gray-100/80 p-7 space-y-5">
          {/* Logo */}
          <div className="text-center">
            <div className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center mb-3 relative"
              style={{ background: 'linear-gradient(135deg, #0052FF 0%, #003ECB 100%)' }}>
              <Building2 size={24} className="text-white" />
              <div className="absolute -bottom-1 -left-1 w-5 h-5 bg-green-500 rounded-lg flex items-center justify-center border-2 border-white">
                <Shield size={10} className="text-white" />
              </div>
            </div>
            <h1 className="text-xl font-black text-gray-900 tracking-tight">HRB — منصة إدارة الأعمال التكاملية</h1>
            <p className="text-xs mt-1 text-gray-500">منصة إدارة الأعمال التكاملية متعددة القطاعات</p>
          </div>

          {/* Tabs */}
          {(authMode === 'login' || authMode === 'register') && (
            <div className="flex bg-gray-50 rounded-2xl p-1 border border-gray-100">
              <button onClick={() => { setAuthMode('login'); setAuthError(''); setRegisterType(null) }}
                className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all duration-200 ${authMode === 'login' ? 'bg-white text-[#0052FF] shadow-sm border border-gray-100' : 'text-gray-400 hover:text-gray-600'}`}>
                تسجيل دخول
              </button>
              <button onClick={() => { setAuthMode('register'); setRegisterType(null); setAuthError('') }}
                className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all duration-200 ${authMode === 'register' ? 'bg-white text-[#0052FF] shadow-sm border border-gray-100' : 'text-gray-400 hover:text-gray-600'}`}>
                حساب جديد
              </button>
            </div>
          )}

          {/* ═══ LOGIN ═══ */}
          {authMode === 'login' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">البريد الإلكتروني</label>
                <div className="relative">
                  <Mail size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input ref={emailRef} type="email" value={email} onChange={e => setEmail(e.target.value)}
                    onKeyDown={e => { handleKeyEvent(e); if (e.key === 'Enter') handleLogin() }}
                    placeholder="admin@company.sa" autoComplete="email"
                    className="w-full pr-11 pl-4 py-3 border border-gray-200 rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 focus:border-[#0052FF] outline-none transition-all" />
                </div>
              </div>
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-semibold text-gray-600">كلمة المرور</label>
                  <button onClick={() => { setAuthMode('forgot-password'); setAuthError('') }}
                    className="text-[11px] text-[#0052FF] font-semibold hover:underline">نسيت كلمة المرور؟</button>
                </div>
                <div className="relative">
                  <Key size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type={showPassword ? 'text' : 'password'} value={password}
                    onChange={e => setPassword(e.target.value)}
                    onKeyDown={e => { handleKeyEvent(e); if (e.key === 'Enter') handleLogin() }}
                    placeholder="••••••••" autoComplete="current-password"
                    className="w-full pr-11 pl-11 py-3 border border-gray-200 rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 focus:border-[#0052FF] outline-none transition-all" />
                  <button type="button" onClick={() => setShowPassword(!showPassword)}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors">
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {capsLock && <p className="text-[11px] text-amber-600 font-semibold mt-1 flex items-center gap-1"><AlertTriangle size={12} /> Caps Lock مفعّل</p>}
              </div>
              {authError && <div className="p-2.5 bg-red-50 border border-red-100 rounded-xl"><p className="text-xs text-red-600 font-semibold">{authError}</p></div>}
              <button onClick={handleLogin} disabled={isLoading}
                className="w-full py-3.5 bg-[#0052FF] hover:bg-[#003ECB] disabled:opacity-70 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 transition-all duration-200 text-sm flex items-center justify-center gap-2 active:scale-[0.97]">
                {isLoading ? <Loader2 size={18} className="animate-spin" /> : <>تسجيل الدخول <ArrowLeft size={16} /></>}
              </button>
              <div className="relative my-1">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-100"></div></div>
                <div className="relative flex justify-center"><span className="bg-white px-4 text-[11px] text-gray-400 font-medium">أو الدخول عبر</span></div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <button onClick={() => handleSocialLogin('google')} disabled={isLoading}
                  className="flex items-center justify-center py-2.5 bg-gray-50 border border-gray-100 rounded-xl hover:bg-white hover:border-gray-200 hover:shadow-sm transition-all duration-200 active:scale-95">
                  <svg className="w-5 h-5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                </button>
                <button onClick={() => handleSocialLogin('microsoft')} disabled={isLoading}
                  className="flex items-center justify-center py-2.5 bg-gray-50 border border-gray-100 rounded-xl hover:bg-white hover:border-gray-200 hover:shadow-sm transition-all duration-200 active:scale-95">
                  <svg className="w-5 h-5" viewBox="0 0 24 24"><rect x="1" y="1" width="10" height="10" fill="#F25022"/><rect x="13" y="1" width="10" height="10" fill="#7FBA00"/><rect x="1" y="13" width="10" height="10" fill="#00A4EF"/><rect x="13" y="13" width="10" height="10" fill="#FFB900"/></svg>
                </button>
                <button onClick={() => handleSocialLogin('apple')} disabled={isLoading}
                  className="flex items-center justify-center py-2.5 bg-gray-50 border border-gray-100 rounded-xl hover:bg-white hover:border-gray-200 hover:shadow-sm transition-all duration-200 active:scale-95">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/></svg>
                </button>
              </div>
            </div>
          )}

          {/* ═══ FORGOT PASSWORD ═══ */}
          {authMode === 'forgot-password' && (
            <div className="space-y-4">
              <div className="text-center">
                <div className="w-12 h-12 rounded-full bg-amber-50 mx-auto flex items-center justify-center mb-3">
                  <Key size={20} className="text-amber-600" />
                </div>
                <h3 className="text-sm font-bold text-gray-900">استعادة كلمة المرور</h3>
                <p className="text-xs text-gray-500 mt-1">أدخل بريدك الإلكتروني وسنرسل لك رمز تحقق لإعادة التعيين</p>
              </div>
              {!forgotSent ? (
                <>
                  <div className="relative">
                    <Mail size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input type="email" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') handleForgotPassword() }}
                      placeholder="admin@company.sa" autoFocus
                      className="w-full pr-11 pl-4 py-3 border border-gray-200 rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 focus:border-[#0052FF] outline-none transition-all" />
                  </div>
                  {authError && <p className="text-xs text-red-500 font-semibold">{authError}</p>}
                  <button onClick={handleForgotPassword} disabled={isLoading}
                    className="w-full py-3 bg-[#0052FF] hover:bg-[#003ECB] disabled:opacity-70 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 transition-all text-sm flex items-center justify-center gap-2 active:scale-[0.97]">
                    {isLoading ? <Loader2 size={16} className="animate-spin" /> : 'إرسال رمز الاستعادة'}
                  </button>
                </>
              ) : (
                <>
                  <div className="p-3 bg-green-50 border border-green-100 rounded-xl text-center">
                    <CheckCircle2 size={22} className="text-green-600 mx-auto mb-1.5" />
                    <p className="text-xs text-green-800 font-bold">إذا كان الحساب فعالًا فسيصل رمز التحقق إلى {forgotEmail}</p>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1.5">رمز التحقق</label>
                    <input type="text" inputMode="numeric" maxLength={6} value={forgotCode}
                      onChange={e => setForgotCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000" autoComplete="one-time-code" autoFocus dir="ltr"
                      className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm text-center tracking-[0.45em] bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 focus:border-[#0052FF] outline-none transition-all" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1.5">كلمة المرور الجديدة</label>
                    <div className="relative">
                      <Key size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input type={showForgotPassword ? 'text' : 'password'} value={forgotPassword}
                        onChange={e => setForgotPassword(e.target.value)}
                        placeholder="12 حرفًا على الأقل" autoComplete="new-password"
                        className="w-full pr-11 pl-11 py-3 border border-gray-200 rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 focus:border-[#0052FF] outline-none transition-all" />
                      <button type="button" onClick={() => setShowForgotPassword(!showForgotPassword)}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors">
                        {showForgotPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1.5">تأكيد كلمة المرور</label>
                    <input type={showForgotPassword ? 'text' : 'password'} value={forgotPasswordConfirm}
                      onChange={e => setForgotPasswordConfirm(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') handleResetPassword() }}
                      placeholder="أعد إدخال كلمة المرور" autoComplete="new-password"
                      className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 focus:border-[#0052FF] outline-none transition-all" />
                  </div>
                  {authError && <p className="text-xs text-red-500 font-semibold">{authError}</p>}
                  <button onClick={handleResetPassword} disabled={isLoading}
                    className="w-full py-3 bg-[#0052FF] hover:bg-[#003ECB] disabled:opacity-70 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 transition-all text-sm flex items-center justify-center gap-2 active:scale-[0.97]">
                    {isLoading ? <Loader2 size={16} className="animate-spin" /> : 'تعيين كلمة المرور والدخول'}
                  </button>
                  <button type="button" onClick={() => { setForgotSent(false); setForgotCode(''); setForgotPassword(''); setForgotPasswordConfirm(''); setAuthError('') }}
                    className="w-full py-1 text-xs text-[#0052FF] font-semibold hover:underline">
                    إعادة إرسال الرمز
                  </button>
                </>
              )}
              <button onClick={() => { setAuthMode('login'); setForgotSent(false); setForgotCode(''); setForgotPassword(''); setForgotPasswordConfirm(''); setAuthError('') }}
                className="w-full py-2 text-xs text-gray-500 font-semibold hover:text-[#0052FF] transition-colors flex items-center justify-center gap-1">
                <ArrowRight size={12} /> العودة لتسجيل الدخول
              </button>
            </div>
          )}

          {/* ═══ REGISTER: TYPE SELECT ═══ */}
          {authMode === 'register' && !registerType && (
            <div className="space-y-3">
              <p className="text-sm font-bold text-gray-800 text-center">اختر نوع الحساب</p>
              <button onClick={() => setRegisterType('enterprise')}
                className="w-full p-4 bg-gray-50/50 border-2 border-gray-100 rounded-2xl text-right hover:border-[#0052FF]/30 hover:bg-blue-50/20 transition-all duration-200 flex items-center gap-3.5 active:scale-[0.98] group">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-50 to-blue-100 flex items-center justify-center group-hover:from-blue-100 group-hover:to-blue-200 transition-all">
                  <Building2 size={22} className="text-[#0052FF]" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-gray-900">شركة / مؤسسة</p>
                  <p className="text-xs text-gray-500 mt-0.5">تسجيل بسجل تجاري</p>
                </div>
                <ArrowLeft size={16} className="text-gray-300 group-hover:text-[#0052FF] transition-colors" />
              </button>
              <button onClick={() => setRegisterType('individual')}
                className="w-full p-4 bg-gray-50/50 border-2 border-gray-100 rounded-2xl text-right hover:border-green-300/50 hover:bg-green-50/20 transition-all duration-200 flex items-center gap-3.5 active:scale-[0.98] group">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-green-50 to-green-100 flex items-center justify-center group-hover:from-green-100 group-hover:to-green-200 transition-all">
                  <User size={22} className="text-green-600" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-gray-900">فرد / عمل حر / أسر منتجة</p>
                  <p className="text-xs text-gray-500 mt-0.5">بدون سجل تجاري</p>
                </div>
                <ArrowLeft size={16} className="text-gray-300 group-hover:text-green-600 transition-colors" />
              </button>
            </div>
          )}

          {/* ═══ REGISTER: FORM ═══ */}
          {authMode === 'register' && registerType && (
            <div className="space-y-3">
              {/* Progress */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-[11px] font-bold text-gray-500">اكتمال البيانات</span>
                  <span className="text-[11px] font-black text-[#0052FF]">{getProgress()}%</span>
                </div>
                <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{ width: `${getProgress()}%`, background: `linear-gradient(90deg, #0052FF ${100 - getProgress()}%, #00C853 100%)` }} />
                </div>
              </div>
              <button onClick={() => setRegisterType(null)} className="text-xs text-[#0052FF] font-bold hover:underline flex items-center gap-1">
                <ArrowRight size={12} /> تغيير نوع الحساب
              </button>

              {/* Name */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">اسم الشخص المسؤول *</label>
                <div className="relative">
                  <User size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="text" value={regResponsible} onChange={e => setRegResponsible(e.target.value)}
                    placeholder="الاسم الثنائي على الأقل" autoFocus
                    className={`w-full pr-11 pl-10 py-3 border rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 outline-none transition-all ${regResponsible && (validateName(regResponsible) ? 'border-green-300 bg-green-50/20' : 'border-red-200 bg-red-50/20')}`} />
                  {regResponsible && (validateName(regResponsible) ? <CheckCircle2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-green-500" /> : <XCircle size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-red-400" />)}
                </div>
              </div>

              {/* Enterprise fields */}
              {registerType === 'enterprise' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">رقم السجل التجاري</label>
                    <div className="relative">
                      <Building2 size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input type="text" value={regCR} onChange={e => handleCRChange(e.target.value)} placeholder="10xxxxxxxx"
                        className={`w-full pr-11 pl-10 py-3 border rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 outline-none transition-all ${regCR && (validateCR(regCR) ? 'border-green-300 bg-green-50/20' : 'border-red-200 bg-red-50/20')}`} />
                      {crLoading && <Loader2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#0052FF] animate-spin" />}
                      {!crLoading && regCR && (validateCR(regCR) ? <CheckCircle2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-green-500" /> : <XCircle size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-red-400" />)}
                    </div>
                    <p className="text-[10px] text-gray-400 mt-0.5 pr-1">10 أرقام — يُجلب اسم المنشأة تلقائياً</p>
                  </div>
                  {crFound && (
                    <div className="p-3 bg-green-50 border border-green-100 rounded-xl flex items-center gap-2">
                      <CheckCircle2 size={14} className="text-green-600 shrink-0" />
                      <p className="text-xs text-green-800 font-bold">{crFound}</p>
                    </div>
                  )}
                </>
              )}

              {/* Email */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">البريد الإلكتروني</label>
                <div className="relative">
                  <Mail size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="email" value={regEmail} onChange={e => setRegEmail(e.target.value)} placeholder="you@example.com"
                    className={`w-full pr-11 pl-10 py-3 border rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 outline-none transition-all ${regEmail && (validateEmail(regEmail) ? 'border-green-300 bg-green-50/20' : 'border-red-200 bg-red-50/20')}`} />
                  {regEmail && (validateEmail(regEmail) ? <CheckCircle2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-green-500" /> : <XCircle size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-red-400" />)}
                </div>
              </div>

              {/* Phone */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">رقم الجوال</label>
                <div className="relative">
                  <Phone size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="tel" value={regPhone} onChange={e => setRegPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="05xxxxxxxx"
                    className={`w-full pr-11 pl-10 py-3 border rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 outline-none transition-all ${regPhone && (validatePhone(regPhone) ? 'border-green-300 bg-green-50/20' : 'border-red-200 bg-red-50/20')}`} />
                  {regPhone && (validatePhone(regPhone) ? <CheckCircle2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-green-500" /> : <XCircle size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-red-400" />)}
                </div>
              </div>

              {/* Password + Strength */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">كلمة المرور</label>
                <div className="relative">
                  <Key size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type={showRegPassword ? 'text' : 'password'} value={regPassword} onChange={e => setRegPassword(e.target.value)}
                    onKeyDown={handleKeyEvent} placeholder="••••••••"
                    className={`w-full pr-11 pl-11 py-3 border rounded-xl text-sm bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-[#0052FF]/20 outline-none transition-all ${regPassword && (validatePassword(regPassword) ? 'border-green-300 bg-green-50/20' : 'border-red-200 bg-red-50/20')}`} />
                  <button type="button" onClick={() => setShowRegPassword(!showRegPassword)}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showRegPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {regPassword && (
                  <div className="mt-1.5 space-y-1">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map(i => (
                        <div key={i} className="flex-1 h-1 rounded-full transition-all duration-300"
                          style={{ backgroundColor: i <= getPasswordStrength(regPassword).score / 20 ? getPasswordStrength(regPassword).color : '#E5E7EB' }} />
                      ))}
                    </div>
                    <p className="text-[10px] font-bold" style={{ color: getPasswordStrength(regPassword).color }}>
                      {getPasswordStrength(regPassword).label}
                    </p>
                  </div>
                )}
                {capsLock && <p className="text-[10px] text-amber-600 font-semibold mt-1 flex items-center gap-1"><AlertTriangle size={10} /> Caps Lock مفعّل</p>}
              </div>

              {authError && <div className="p-2.5 bg-red-50 border border-red-100 rounded-xl"><p className="text-xs text-red-600 font-semibold">{authError}</p></div>}

              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <input id="legal-acceptance" type="checkbox" checked={legalAccepted} onChange={e => setLegalAccepted(e.target.checked)} className="mt-0.5 size-4" />
                <label htmlFor="legal-acceptance" className="text-xs leading-5 text-slate-600">أقر بالاطلاع على سياسة الخصوصية وشروط الاستخدام. <button type="button" onClick={() => setShowLegal(true)} className="font-bold text-[#0052FF] hover:underline">قراءة الإقرار</button></label>
              </div>
              <button onClick={handleRegister} disabled={isLoading}
                className="w-full py-3.5 bg-[#0052FF] hover:bg-[#003ECB] disabled:opacity-70 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 transition-all duration-200 text-sm flex items-center justify-center gap-2 active:scale-[0.97]">
                {isLoading ? <Loader2 size={18} className="animate-spin" /> : 'متابعة التسجيل المتحقق'}
              </button>
              <button type="button" onClick={() => { window.location.href = '/' }} className="w-full py-2 text-xs font-bold text-slate-600 hover:text-[#0052FF]">استمر في التجربة العامة بلا بيانات</button>

              <div className="relative my-1">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-100"></div></div>
                <div className="relative flex justify-center"><span className="bg-white px-4 text-[11px] text-gray-400 font-medium">أو التسجيل عبر</span></div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <button onClick={() => handleSocialLogin('google')} disabled={isLoading}
                  className="flex items-center justify-center py-2.5 bg-gray-50 border border-gray-100 rounded-xl hover:bg-white hover:border-gray-200 hover:shadow-sm transition-all duration-200 active:scale-95">
                  <svg className="w-5 h-5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                </button>
                <button onClick={() => handleSocialLogin('microsoft')} disabled={isLoading}
                  className="flex items-center justify-center py-2.5 bg-gray-50 border border-gray-100 rounded-xl hover:bg-white hover:border-gray-200 hover:shadow-sm transition-all duration-200 active:scale-95">
                  <svg className="w-5 h-5" viewBox="0 0 24 24"><rect x="1" y="1" width="10" height="10" fill="#F25022"/><rect x="13" y="1" width="10" height="10" fill="#7FBA00"/><rect x="1" y="13" width="10" height="10" fill="#00A4EF"/><rect x="13" y="13" width="10" height="10" fill="#FFB900"/></svg>
                </button>
                <button onClick={() => handleSocialLogin('apple')} disabled={isLoading}
                  className="flex items-center justify-center py-2.5 bg-gray-50 border border-gray-100 rounded-xl hover:bg-white hover:border-gray-200 hover:shadow-sm transition-all duration-200 active:scale-95">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/></svg>
                </button>
              </div>
            </div>
          )}

          {/* ═══ OTP VERIFY ═══ */}
          {authMode === 'otp-verify' && (
            <div className="space-y-4">
              <div className="text-center">
                <div className="w-12 h-12 rounded-full bg-blue-50 mx-auto flex items-center justify-center mb-3">
                  <Shield size={20} className="text-[#0052FF]" />
                </div>
                <h3 className="text-sm font-bold text-gray-900">التحقق من الهوية</h3>
                <p className="text-xs text-gray-500 mt-1">
                  تم إرسال رمز التحقق إلى: <span className="font-bold text-gray-700">{email || regEmail || regPhone}</span>
                </p>
              </div>
              {/* 6-box OTP */}
              <div className="flex gap-2 justify-center" dir="ltr" onPaste={handleOtpPaste}>
                {otp.map((digit, idx) => (
                  <input key={idx} ref={el => { otpRefs.current[idx] = el }}
                    type="text" inputMode="numeric" maxLength={1} value={digit}
                    onChange={e => handleOtpChange(idx, e.target.value)}
                    onKeyDown={e => handleOtpKeyDown(idx, e)}
                    autoFocus={idx === 0}
                    className={`w-11 h-12 text-center text-lg font-bold border-2 rounded-xl outline-none transition-all duration-200 ${
                      digit ? 'border-[#0052FF] bg-blue-50/30 text-[#0052FF]' : 'border-gray-200 bg-gray-50 text-gray-900'
                    } focus:border-[#0052FF] focus:ring-2 focus:ring-[#0052FF]/20`} />
                ))}
              </div>
              {authError && <div className="p-2.5 bg-red-50 border border-red-100 rounded-xl"><p className="text-xs text-red-600 font-semibold text-center">{authError}</p></div>}
              <button onClick={handleOtpVerify} disabled={isLoading}
                className="w-full py-3.5 bg-[#0052FF] hover:bg-[#003ECB] disabled:opacity-70 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 transition-all duration-200 text-sm flex items-center justify-center gap-2 active:scale-[0.97]">
                {isLoading ? <Loader2 size={18} className="animate-spin" /> : 'تأكيد والدخول'}
              </button>
              <div className="flex items-center justify-between">
                <button onClick={() => { setAuthMode('login'); setOtpSent(false); setOtp(['','','','','','']) }}
                  className="text-xs text-gray-500 font-semibold hover:text-[#0052FF] transition-colors flex items-center gap-1">
                  <ArrowRight size={12} /> العودة
                </button>
                <button className="text-xs text-[#0052FF] font-semibold hover:underline">إعادة إرسال الرمز</button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <p className="text-[11px] text-center text-gray-400 mt-4 font-medium">
          HRB ENGINE V6.3 • HRB — منصة إدارة الأعمال التكاملية • جميع الحقوق محفوظة 2026
        </p>
        {showLegal && <KSALegalWaiverModal open={showLegal} onAccept={handleLegalAccept} onClose={() => setShowLegal(false)} />}
      </div>
    </div>
  )
}
