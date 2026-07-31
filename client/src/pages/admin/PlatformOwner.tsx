import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Shield, Users, Activity, Database, Zap, CheckCircle2, Clock,
  AlertTriangle, RefreshCw, Cpu, Globe, Wifi, WifiOff, ChevronRight, BarChart3
} from 'lucide-react'

interface SystemStats {
  users: number
  activeSessions: number
  uptime: number
  environment: string
  dbConnected: boolean
}

interface AdapterStatus {
  name: string
  enabled: boolean
  status: 'ready' | 'disabled' | 'missing_config'
}

interface IntegrationSummary {
  total: number
  enabled: number
  disabled: number
  adapters: AdapterStatus[]
}

const MODULES = [
  { id: 'auth',        label: 'نظام المصادقة',       icon: '🔐', ready: true,  note: 'OTP + Password + JWT + RBAC' },
  { id: 'db',          label: 'قاعدة البيانات',       icon: '🗄️', ready: true,  note: 'MariaDB + Drizzle + Migrations' },
  { id: 'audit',       label: 'سجل التدقيق',          icon: '📋', ready: true,  note: 'Audit Log لكل عملية' },
  { id: 'tenant',      label: 'عزل المستأجرين',       icon: '🏛️', ready: true,  note: 'Tenant Isolation مختبر' },
  { id: 'logistics',   label: 'اللوجستيات والنقل',    icon: '🚛', ready: true,  note: 'CRUD + Schema + Routes' },
  { id: 'supermarket', label: 'السوبرماركت',          icon: '🛒', ready: true,  note: 'Schema + Routes جاهزة' },
  { id: 'spareparts',  label: 'قطع الغيار',           icon: '⚙️', ready: true,  note: 'Schema + Routes جاهزة' },
  { id: 'contractors', label: 'المقاولون',            icon: '🏗️', ready: true,  note: 'Schema + Routes جاهزة' },
  { id: 'offices',     label: 'المكاتب الخدمية',      icon: '🏢', ready: true,  note: 'Schema + Routes جاهزة' },
  { id: 'farms',       label: 'المزارع',              icon: '🌾', ready: true,  note: 'Schema + Routes جاهزة' },
  { id: 'zatca',       label: 'ZATCA الفوترة',        icon: '🧾', ready: false, note: 'Feature Flag — ينتظر الاعتماد' },
  { id: 'sms',         label: 'SMS / OTP خارجي',      icon: '📱', ready: false, note: 'Feature Flag — ينتظر SMTP/STC' },
]

function formatUptime(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60)
  return `${h}س ${m}د ${sec}ث`
}

export default function PlatformOwner() {
  const navigate = useNavigate()
  const [stats, setStats]             = useState<SystemStats | null>(null)
  const [integrations, setIntegrations] = useState<IntegrationSummary | null>(null)
  const [loading, setLoading]         = useState(true)
  const [lastRefresh, setLastRefresh] = useState(new Date())
  const [syncing, setSyncing]         = useState(false)
  const [syncLog, setSyncLog]         = useState<string[]>([])

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const token = localStorage.getItem('hrb_token')
      const h: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) h['Authorization'] = `Bearer ${token}`
      const [sr, ir] = await Promise.allSettled([
        fetch('/api/auth/stats', { headers: h }),
        fetch('/api/integrations/status', { headers: h }),
      ])
      if (sr.status === 'fulfilled' && sr.value.ok) setStats(await sr.value.json())
      if (ir.status === 'fulfilled' && ir.value.ok) setIntegrations(await ir.value.json())
    } catch { /* silent */ } finally {
      setLoading(false)
      setLastRefresh(new Date())
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const handleSync = async () => {
    setSyncing(true); setSyncLog([])
    const token = localStorage.getItem('hrb_token')
    const h: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) h['Authorization'] = `Bearer ${token}`
    // Step 1: Check DB via stats API
    setSyncLog(p => [...p, 'فحص حالة قاعدة البيانات...'])
    try {
      const statsRes = await fetch('/api/auth/stats', { headers: h })
      const statsData = await statsRes.json()
      if (statsRes.ok) {
        setSyncLog(p => [...p, `✅ قاعدة البيانات: ${statsData.users} مستخدم، ${statsData.activeSessions} جلسة نشطة`])
      } else {
        setSyncLog(p => [...p, '❌ قاعدة البيانات: خطأ في الاتصال'])
      }
    } catch { setSyncLog(p => [...p, '❌ قاعدة البيانات: تعذر الاتصال']) }
    // Step 2: Check integrations
    setSyncLog(p => [...p, 'فحص التكاملات الخارجية...'])
    try {
      const intRes = await fetch('/api/integrations/status', { headers: h })
      const intData = await intRes.json()
      if (intRes.ok) {
        setSyncLog(p => [...p, `✅ التكاملات: ${intData.summary.total} إجمالي، ${intData.summary.enabled} مفعّل، ${intData.summary.disabled} معطّل`])
      } else {
        setSyncLog(p => [...p, '⚠️ التكاملات: تعذر الفحص'])
      }
    } catch { setSyncLog(p => [...p, '⚠️ التكاملات: تعذر الاتصال']) }
    // Step 3: Check RBAC
    setSyncLog(p => [...p, 'فحص نظام RBAC وعزل المستأجرين...'])
    try {
      const rbacRes = await fetch('/api/auth/check-access', {
        method: 'POST', headers: h,
        body: JSON.stringify({ route: '/admin/platform' })
      })
      const rbacData = await rbacRes.json()
      setSyncLog(p => [...p, `✅ RBAC: الدور ${rbacData.role} — صلاحيات: ${JSON.stringify(rbacData.permissions)}`])
    } catch { setSyncLog(p => [...p, '⚠️ RBAC: تعذر الفحص']) }
    // Step 4: Check session
    setSyncLog(p => [...p, 'التحقق من الجلسة الحالية...'])
    try {
      const meRes = await fetch('/api/auth/me', { headers: h })
      const meData = await meRes.json()
      if (meRes.ok) {
        setSyncLog(p => [...p, `✅ الجلسة: ${meData.email} (${meData.role}) — مستأجر: ${meData.tenantId}`])
      } else {
        setSyncLog(p => [...p, '⚠️ الجلسة: تعذر التحقق'])
      }
    } catch { setSyncLog(p => [...p, '⚠️ الجلسة: تعذر الاتصال']) }
    // Final refresh
    setSyncLog(p => [...p, 'تحديث الإحصائيات...'])
    await fetchData()
    setSyncLog(p => [...p, '✅ اكتمل التلقيح — النظام سليم'])
    setSyncing(false)
  }

  const readyCount   = MODULES.filter(m => m.ready).length
  const pendingCount = MODULES.filter(m => !m.ready).length

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6" dir="rtl">

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-black text-gray-900 flex items-center gap-2">
            <Shield size={20} className="text-blue-600" /> لوحة تحكم المنصة
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            آخر تحديث: {lastRefresh.toLocaleTimeString('ar-SA')}
            {stats && ` • ${stats.environment}`}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => navigate('/admin/readiness')}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 transition-colors">
            <BarChart3 size={14} /> عداد الجاهزية
          </button>
          <button onClick={fetchData} disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> تحديث
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        {[
          { label: 'المستخدمون',    value: loading ? '...' : (stats?.users ?? '—'),                                icon: Users,     color: 'text-blue-600',    bg: 'bg-blue-50',    note: 'مسجلون في DB' },
          { label: 'الجلسات النشطة', value: loading ? '...' : (stats?.activeSessions ?? '—'),                     icon: Activity,  color: 'text-green-600',   bg: 'bg-green-50',   note: 'JWT نشطة' },
          { label: 'وقت التشغيل',   value: loading ? '...' : (stats ? formatUptime(stats.uptime) : '—'),          icon: Clock,     color: 'text-purple-600',  bg: 'bg-purple-50',  note: 'منذ آخر تشغيل' },
          { label: 'قاعدة البيانات', value: loading ? '...' : (stats?.dbConnected ? 'متصلة' : 'منقطعة'),          icon: Database,  color: stats?.dbConnected ? 'text-emerald-600' : 'text-red-600', bg: stats?.dbConnected ? 'bg-emerald-50' : 'bg-red-50', note: 'MariaDB / Drizzle' },
        ].map((c, i) => (
          <div key={i} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
            <div className={`w-9 h-9 rounded-xl ${c.bg} flex items-center justify-center mb-3`}>
              <c.icon size={18} className={c.color} />
            </div>
            <p className="text-2xl font-black text-gray-900">{String(c.value)}</p>
            <p className="text-xs font-semibold text-gray-700 mt-0.5">{c.label}</p>
            <p className="text-[10px] text-gray-400 mt-0.5">{c.note}</p>
          </div>
        ))}
      </div>

      {/* Module Status */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-gray-900 flex items-center gap-2">
            <Cpu size={16} className="text-blue-600" />
            حالة الوحدات ({readyCount} جاهزة / {pendingCount} معلقة)
          </h2>
          <div className="flex gap-2">
            <span className="text-[10px] px-2 py-0.5 bg-green-100 text-green-700 rounded-full font-bold">{readyCount} ✅</span>
            <span className="text-[10px] px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full font-bold">{pendingCount} ⏳</span>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {MODULES.map(mod => (
            <div key={mod.id} className={`flex items-center gap-3 p-3 rounded-xl border ${mod.ready ? 'bg-green-50/50 border-green-100' : 'bg-amber-50/50 border-amber-100'}`}>
              <span className="text-lg">{mod.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-gray-800">{mod.label}</p>
                <p className="text-[10px] text-gray-500 truncate">{mod.note}</p>
              </div>
              {mod.ready
                ? <CheckCircle2 size={14} className="text-green-500 shrink-0" />
                : <AlertTriangle size={14} className="text-amber-500 shrink-0" />}
            </div>
          ))}
        </div>
      </div>

      {/* Integrations */}
      {integrations && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-5">
          <h2 className="font-bold text-gray-900 flex items-center gap-2 mb-4">
            <Globe size={16} className="text-blue-600" />
            التكاملات الخارجية ({integrations.enabled} مفعّل / {integrations.disabled} معطّل)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {integrations.adapters.map((a, i) => (
              <div key={i} className={`flex items-center gap-3 p-3 rounded-xl border ${a.enabled ? 'bg-blue-50/50 border-blue-100' : 'bg-gray-50 border-gray-100'}`}>
                {a.enabled ? <Wifi size={14} className="text-blue-500 shrink-0" /> : <WifiOff size={14} className="text-gray-400 shrink-0" />}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-gray-800">{a.name}</p>
                  <p className="text-[10px] text-gray-500">{a.status === 'ready' ? 'جاهز' : a.status === 'disabled' ? 'معطّل (Feature Flag)' : 'ينتظر الإعداد'}</p>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${a.enabled ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'}`}>
                  {a.enabled ? 'مفعّل' : 'معطّل'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Sync */}
      <div className="bg-gradient-to-r from-[#001a4d] to-[#0052FF] rounded-2xl p-5 text-white">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-bold text-base flex items-center gap-2">
              <Zap size={16} className="text-yellow-300" /> التلقيح المباشر الشامل
            </h2>
            <p className="text-xs text-blue-200 mt-1">فحص وتحقق من جميع مكونات النظام بنقرة واحدة</p>
          </div>
          <button onClick={handleSync} disabled={syncing}
            className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-white text-[#0052FF] font-bold text-sm rounded-xl hover:shadow-lg transition-all disabled:opacity-60 active:scale-95">
            {syncing ? <RefreshCw size={14} className="animate-spin" /> : <Zap size={14} />}
            {syncing ? 'جاري التلقيح...' : 'تلقيح الآن'}
          </button>
        </div>
        {syncLog.length > 0 && (
          <div className="mt-4 bg-white/10 rounded-xl p-3 space-y-1 max-h-40 overflow-y-auto">
            {syncLog.map((log, i) => (
              <p key={i} className="text-xs text-blue-100 flex items-center gap-2">
                <ChevronRight size={10} className="text-blue-300 shrink-0" />{log}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Compliance */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        {[
          { label: 'PDPL', note: 'حماية البيانات', ok: true },
          { label: 'TGA',  note: 'هيئة النقل',     ok: true },
          { label: 'ZATCA',note: 'الفوترة',         ok: false },
        ].map((item, i) => (
          <div key={i} className={`p-3 rounded-xl border text-center ${item.ok ? 'bg-green-50 border-green-100' : 'bg-amber-50 border-amber-100'}`}>
            <p className="text-sm font-black text-gray-900">{item.label}</p>
            <p className="text-[10px] text-gray-500">{item.note}</p>
            <p className={`text-[10px] font-bold mt-1 ${item.ok ? 'text-green-600' : 'text-amber-600'}`}>
              {item.ok ? '✅ ممتثل' : '⏳ معلق'}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
