/**
 * BND-35 — Sensitive Data Bridge
 * تصنيف البيانات الحساسة وإدارة التشفير والحجب
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, ChevronLeft, AlertTriangle, CheckCircle2, Eye, EyeOff, Shield, Info } from 'lucide-react'

interface DataClass {
  id: string
  name: string
  nameAr: string
  examples: string[]
  redacted: boolean
  excludedFromAnalytics: boolean
  excludedFromLogs: boolean
  encrypted: boolean
  userHeldKey: boolean
}

const DATA_CLASSES: DataClass[] = [
  { id: 'pii', name: 'PII', nameAr: 'البيانات الشخصية', examples: ['الاسم', 'البريد الإلكتروني', 'رقم الهوية'], redacted: true, excludedFromAnalytics: true, excludedFromLogs: true, encrypted: true, userHeldKey: false },
  { id: 'financial', name: 'Financial', nameAr: 'البيانات المالية', examples: ['رقم الحساب', 'IBAN', 'بيانات البطاقة'], redacted: true, excludedFromAnalytics: true, excludedFromLogs: true, encrypted: true, userHeldKey: false },
  { id: 'location', name: 'Location', nameAr: 'بيانات الموقع', examples: ['GPS', 'العنوان', 'مسار الرحلة'], redacted: false, excludedFromAnalytics: false, excludedFromLogs: false, encrypted: false, userHeldKey: false },
  { id: 'credentials', name: 'Credentials', nameAr: 'بيانات الاعتماد', examples: ['كلمات المرور', 'API Keys', 'Tokens'], redacted: true, excludedFromAnalytics: true, excludedFromLogs: true, encrypted: true, userHeldKey: true },
  { id: 'health', name: 'Health', nameAr: 'البيانات الصحية', examples: ['السجلات الطبية', 'التأمين الصحي'], redacted: true, excludedFromAnalytics: true, excludedFromLogs: true, encrypted: true, userHeldKey: false },
]

export default function SensitiveDataPage() {
  const navigate = useNavigate()
  const [sensitiveMode, setSensitiveMode] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-red-700 flex items-center justify-center"><Lock className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">البيانات الحساسة</h1>
          <p className="text-xs text-gray-400">Sensitive Data Bridge — Classification + Redaction | BND-35</p>
        </div>
      </div>

      {/* Sensitive Mode Toggle */}
      <div className="mb-6 p-4 rounded-2xl border border-white/10 bg-white/5">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <h3 className="font-semibold text-white mb-1">وضع البيانات الحساسة</h3>
            <p className="text-xs text-gray-400 mb-2">
              عند التفعيل: تُحجب البيانات الحساسة من السجلات والتحليلات، وتُشفَّر في قاعدة البيانات.
            </p>
            <div className="flex items-start gap-2 p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
              <AlertTriangle className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
              <p className="text-xs text-yellow-300">
                تحذير: إذا كنت تحمل المفتاح بنفسك، فقدانه يعني فقدان البيانات نهائياً. لا يمكن للمشرف استرداده.
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowConfirm(true)}
            className={`mr-4 relative w-12 h-6 rounded-full transition-colors ${sensitiveMode ? 'bg-green-500' : 'bg-gray-600'}`}
          >
            <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${sensitiveMode ? 'right-1' : 'left-1'}`} />
          </button>
        </div>
        <div className="mt-2 text-xs text-gray-500">
          الحالة الحالية: <span className={sensitiveMode ? 'text-green-400' : 'text-gray-400'}>{sensitiveMode ? 'مفعّل' : 'غير مفعّل'}</span>
          {' | '}التنفيذ الكامل: CLAUDE_TASK_5
        </div>
      </div>

      {/* Confirmation Dialog */}
      {showConfirm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[#1a1f35] rounded-2xl border border-white/20 p-6 max-w-sm w-full" dir="rtl">
            <h3 className="font-bold text-white mb-2">تأكيد تغيير الإعداد</h3>
            <p className="text-sm text-gray-300 mb-4">
              {sensitiveMode ? 'سيتم إلغاء تفعيل وضع البيانات الحساسة.' : 'سيتم تفعيل وضع البيانات الحساسة. قد يؤثر هذا على الأداء والوصول.'}
            </p>
            <div className="flex gap-3">
              <button onClick={() => { setSensitiveMode(!sensitiveMode); setShowConfirm(false) }}
                className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors">تأكيد</button>
              <button onClick={() => setShowConfirm(false)}
                className="flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm transition-colors">إلغاء</button>
            </div>
          </div>
        </div>
      )}

      {/* Data Classes */}
      <h3 className="text-sm font-semibold text-gray-300 mb-3">تصنيفات البيانات</h3>
      <div className="space-y-3">
        {DATA_CLASSES.map(dc => (
          <div key={dc.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-start justify-between mb-2">
              <div>
                <div className="font-medium text-white text-sm">{dc.nameAr}</div>
                <div className="text-xs text-gray-500">{dc.examples.join(' · ')}</div>
              </div>
              {dc.userHeldKey && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-400">مفتاح المستخدم</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { label: 'حجب في السجلات', ok: dc.redacted },
                { label: 'مستبعد من التحليلات', ok: dc.excludedFromAnalytics },
                { label: 'مستبعد من الـ Logs', ok: dc.excludedFromLogs },
                { label: 'مشفَّر', ok: dc.encrypted },
              ].map(check => (
                <div key={check.label} className="flex items-center gap-1.5">
                  {check.ok ? <CheckCircle2 className="w-3 h-3 text-green-400" /> : <AlertTriangle className="w-3 h-3 text-yellow-400" />}
                  <span className={check.ok ? 'text-gray-300' : 'text-gray-500'}>{check.label}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-035 | التنفيذ الكامل (AES-256 + user-held-key): CLAUDE_TASK_5 | ITEM_35_STATUS=LIMITED
        <br />ملاحظة: "لا يراه المشرف مطلقاً" يتطلب user-held-key implementation من CLAUDE_TASK_5.
      </div>
    </div>
  )
}
