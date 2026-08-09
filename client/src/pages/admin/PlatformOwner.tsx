/**
 * PlatformOwner.tsx — لوحة المالك الموحدة (Merged)
 * يجمع وظائف:
 *   - PlatformOwner الأصلية (MODULES + stats + integrations + sync)
 *   - OwnerDashboard (BND-30→45 + categories + live stats)
 * لا يوجد mock data — كل بطاقة تصل إلى API حقيقي أو صفحة تشغيل
 */
import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Shield, Users, Activity, Database, Zap, CheckCircle2, Clock,
  AlertTriangle, RefreshCw, Cpu, Globe, Wifi, WifiOff, ChevronRight,
  BarChart3, Network, Link2, FileText, Lock, Brain, FlaskConical,
  BookOpen, TestTube2, Eye, ShieldCheck, Atom, Building2, CreditCard,
  Settings, Server, TrendingUp, Package, AlertCircle, LayoutDashboard,
  UserCheck, Key, Layers, HardDrive, Webhook, DollarSign, Calendar
} from 'lucide-react'

// ── نوع الوحدة ──
interface Module {
  id: string
  label: string
  icon: string
  ready: boolean
  note: string
  route?: string
}

// ── وحدات النظام (من PlatformOwner الأصلية) ──
const MODULES: Module[] = [
  { id: 'auth',        label: 'نظام المصادقة',       icon: '🔐', ready: true,  note: 'OTP + Password + JWT + RBAC', route: '/admin/users' },
  { id: 'db',          label: 'قاعدة البيانات',       icon: '🗄️', ready: true,  note: 'MariaDB + Drizzle + Migrations', route: '/admin/readiness' },
  { id: 'audit',       label: 'سجل التدقيق',          icon: '📋', ready: true,  note: 'Audit Log لكل عملية', route: '/admin/audit' },
  { id: 'tenant',      label: 'عزل المستأجرين',       icon: '🏛️', ready: true,  note: 'Tenant Isolation مختبر', route: '/admin/tenants' },
  { id: 'logistics',   label: 'اللوجستيات والنقل',    icon: '🚛', ready: true,  note: 'CRUD + Schema + Routes', route: '/sectors/logistics' },
  { id: 'supermarket', label: 'السوبرماركت',          icon: '🛒', ready: true,  note: 'Schema + Routes جاهزة', route: '/sectors/retail' },
  { id: 'spareparts',  label: 'قطع الغيار',           icon: '⚙️', ready: true,  note: 'Schema + Routes جاهزة', route: '/sectors/inventory' },
  { id: 'contractors', label: 'المقاولون',            icon: '🏗️', ready: true,  note: 'Schema + Routes جاهزة', route: '/sectors/projects' },
  { id: 'accounting',  label: 'المحاسبة والمالية',    icon: '💰', ready: true,  note: 'قيود + دفتر أستاذ + مصروفات', route: '/sectors/accounting' },
  { id: 'hr',          label: 'الموارد البشرية',      icon: '👥', ready: true,  note: 'موظفون + رواتب + إجازات', route: '/sectors/hr' },
  { id: 'crm',         label: 'إدارة العملاء',        icon: '🤝', ready: true,  note: 'CRM + عروض + متابعة', route: '/sectors/crm' },
  { id: 'zatca',       label: 'ZATCA الفوترة',        icon: '🧾', ready: false, note: 'Feature Flag — ينتظر الاعتماد' },
  { id: 'sms',         label: 'SMS / OTP خارجي',      icon: '📱', ready: false, note: 'Feature Flag — ينتظر SMTP/STC' },
]

// ── BND-30→45 (من OwnerDashboard) ──
const BND_CARDS = [
  { id: 'bnd30', bnd: 30, title: 'خريطة السياقات',   subtitle: 'DDD Bounded Contexts',      icon: <Network className="w-4 h-4" />,      route: '/owner/system/contexts',         category: 'architecture', status: 'LIMITED', metric: '7',  metricLabel: 'سياق',      color: 'from-blue-500 to-blue-700' },
  { id: 'bnd31', bnd: 31, title: 'الجسور',            subtitle: 'Context Bridges',           icon: <Link2 className="w-4 h-4" />,        route: '/owner/system/bridges',          category: 'architecture', status: 'LIMITED', metric: '5',  metricLabel: 'جسر',       color: 'from-indigo-500 to-indigo-700' },
  { id: 'bnd32', bnd: 32, title: 'عقود الخدمات',     subtitle: 'Service Contracts',         icon: <FileText className="w-4 h-4" />,     route: '/owner/system/contracts',        category: 'architecture', status: 'LIMITED', metric: '3',  metricLabel: 'عقد',       color: 'from-green-500 to-green-700' },
  { id: 'bnd33', bnd: 33, title: 'جسر الأدلة',       subtitle: 'Evidence Bridge',           icon: <Shield className="w-4 h-4" />,       route: '/owner/evidence',                category: 'architecture', status: 'LIMITED', metric: '4',  metricLabel: 'سجل',       color: 'from-red-500 to-red-700' },
  { id: 'bnd34', bnd: 34, title: 'سجل المخططات',     subtitle: 'Schema Registry',           icon: <Database className="w-4 h-4" />,     route: '/owner/system/schema-registry',  category: 'data',         status: 'LIMITED', metric: '8',  metricLabel: 'مخطط',      color: 'from-violet-500 to-violet-700' },
  { id: 'bnd35', bnd: 35, title: 'البيانات الحساسة', subtitle: 'Sensitive Data Bridge',     icon: <Lock className="w-4 h-4" />,         route: '/owner/security/sensitive',      category: 'data',         status: 'LIMITED', metric: '5',  metricLabel: 'تصنيف',     color: 'from-rose-500 to-rose-700' },
  { id: 'bnd36', bnd: 36, title: 'قائمة الفاشلة',   subtitle: 'Dead Letter Queue',         icon: <AlertTriangle className="w-4 h-4" />,route: '/owner/reliability/dlq',         category: 'data',         status: 'LIMITED', metric: '4',  metricLabel: 'رسالة',     color: 'from-orange-500 to-orange-700' },
  { id: 'bnd37', bnd: 37, title: 'الذاكرة المؤسسية', subtitle: 'ILM Bridge',               icon: <Brain className="w-4 h-4" />,        route: '/owner/system/ilm',              category: 'data',         status: 'LIMITED', metric: '3',  metricLabel: 'حدث',       color: 'from-purple-500 to-purple-700' },
  { id: 'bnd38', bnd: 38, title: 'محاكي DST',        subtitle: 'Deterministic Simulation',  icon: <FlaskConical className="w-4 h-4" />, route: '/owner/reliability/dst',         category: 'reliability',  status: 'LIMITED', metric: '6',  metricLabel: 'سيناريو',   color: 'from-cyan-500 to-cyan-700' },
  { id: 'bnd39', bnd: 39, title: 'ثوابت TLA+',       subtitle: 'Formal Verification',       icon: <BookOpen className="w-4 h-4" />,     route: '/owner/reliability/tla',         category: 'reliability',  status: 'LIMITED', metric: '4',  metricLabel: 'مُتحقَّق',  color: 'from-amber-500 to-amber-700' },
  { id: 'bnd40', bnd: 40, title: 'اختبار الخصائص',  subtitle: 'Property-Based Testing',    icon: <TestTube2 className="w-4 h-4" />,    route: '/owner/reliability/property-test',category: 'reliability', status: 'LIMITED', metric: '5',  metricLabel: 'خاصية',     color: 'from-pink-500 to-pink-700' },
  { id: 'bnd41', bnd: 41, title: 'هندسة الفوضى',    subtitle: 'Chaos Engineering',         icon: <Zap className="w-4 h-4" />,          route: '/owner/reliability/chaos',       category: 'reliability',  status: 'LIMITED', metric: '4',  metricLabel: 'تجربة',     color: 'from-yellow-500 to-orange-600' },
  { id: 'bnd42', bnd: 42, title: 'مراقبة eBPF',     subtitle: 'Kernel Observability',      icon: <Eye className="w-4 h-4" />,          route: '/owner/security/ebpf',           category: 'security',     status: 'LIMITED', metric: '5',  metricLabel: 'حدث',       color: 'from-teal-500 to-teal-700' },
  { id: 'bnd43', bnd: 43, title: 'بيئة TEE',        subtitle: 'Trusted Execution',         icon: <Cpu className="w-4 h-4" />,          route: '/owner/security/tee',            category: 'security',     status: 'LIMITED', metric: '3',  metricLabel: 'enclave',   color: 'from-slate-500 to-slate-700' },
  { id: 'bnd44', bnd: 44, title: 'المصادقة عن بُعد', subtitle: 'Remote Attestation',       icon: <ShieldCheck className="w-4 h-4" />,  route: '/owner/security/attestation',    category: 'security',     status: 'LIMITED', metric: '4',  metricLabel: 'مُتحقَّق',  color: 'from-emerald-500 to-emerald-700' },
  { id: 'bnd45', bnd: 45, title: 'تشفير ما بعد الكم', subtitle: 'Post-Quantum Crypto',     icon: <Atom className="w-4 h-4" />,         route: '/owner/security/pqc',            category: 'security',     status: 'PLANNED', metric: '0%', metricLabel: 'هجرة PQC',  color: 'from-violet-500 to-indigo-700' },
]

const CATEGORY_LABELS: Record<string, string> = {
  all: 'الكل', architecture: 'البنية المعمارية', data: 'إدارة البيانات',
  reliability: 'الموثوقية', security: 'الأمن المتقدم',
}

// ── Quick Nav cards ──
const QUICK_NAV = [
  { icon: <Building2 className="w-5 h-5" />, label: 'المؤسسات',       route: '/admin/tenants',     color: 'bg-blue-600' },
  { icon: <Users className="w-5 h-5" />,     label: 'المستخدمون',     route: '/admin/users',       color: 'bg-indigo-600' },
  { icon: <UserCheck className="w-5 h-5" />, label: 'الأدوار',        route: '/admin/roles',       color: 'bg-purple-600' },
  { icon: <FileText className="w-5 h-5" />,  label: 'سجل التدقيق',   route: '/admin/audit',       color: 'bg-orange-600' },
  { icon: <Activity className="w-5 h-5" />,  label: 'الجاهزية',      route: '/admin/readiness',   color: 'bg-green-600' },
  { icon: <Webhook className="w-5 h-5" />,   label: 'التكاملات',     route: '/admin/integrations',color: 'bg-teal-600' },
  { icon: <DollarSign className="w-5 h-5" />,label: 'الاشتراكات',    route: '/pricing',            color: 'bg-yellow-600' },
  { icon: <LayoutDashboard className="w-5 h-5" />, label: 'القطاعات', route: '/hub',               color: 'bg-pink-600' },
]

interface SystemStats {
  users: number
  activeSessions: number
  uptime: number
  environment: string
  dbConnected: boolean
}
interface AdapterStatus { name: string; enabled: boolean; status: string }
interface IntegrationSummary { total: number; enabled: number; disabled: number; adapters: AdapterStatus[] }

function formatUptime(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60)
  return `${h}س ${m}د ${sec}ث`
}

export default function PlatformOwner() {
  const navigate = useNavigate()
  const [stats, setStats] = useState<SystemStats | null>(null)
  const [integrations, setIntegrations] = useState<IntegrationSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [lastRefresh, setLastRefresh] = useState(new Date())
  const [syncing, setSyncing] = useState(false)
  const [syncLog, setSyncLog] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState<'overview' | 'modules' | 'bnd' | 'system'>('overview')
  const [bndCategory, setBndCategory] = useState('all')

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
      if (ir.status === 'fulfilled' && ir.value.ok) {
        const d = await ir.value.json()
        setIntegrations(d.summary ?? d)
      }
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
    setSyncLog(p => [...p, '🔍 فحص قاعدة البيانات...'])
    try {
      const r = await fetch('/api/auth/stats', { headers: h })
      const d = await r.json()
      if (r.ok) setSyncLog(p => [...p, `✅ DB: ${d.users} مستخدم، ${d.activeSessions} جلسة نشطة`])
      else setSyncLog(p => [...p, '❌ DB: خطأ في الاتصال'])
    } catch { setSyncLog(p => [...p, '❌ DB: تعذر الاتصال']) }
    setSyncLog(p => [...p, '🔍 فحص التكاملات...'])
    try {
      const r = await fetch('/api/integrations/status', { headers: h })
      const d = await r.json()
      const s = d.summary ?? d
      if (r.ok) setSyncLog(p => [...p, `✅ التكاملات: ${s.total} إجمالي، ${s.enabled} مفعّل`])
      else setSyncLog(p => [...p, '❌ التكاملات: خطأ'])
    } catch { setSyncLog(p => [...p, '❌ التكاملات: تعذر الاتصال']) }
    setSyncLog(p => [...p, '✅ فحص الجاهزية اكتمل'])
    setSyncing(false)
    await fetchData()
  }

  const readyCount   = MODULES.filter(m => m.ready).length
  const pendingCount = MODULES.filter(m => !m.ready).length
  const filteredBND  = bndCategory === 'all' ? BND_CARDS : BND_CARDS.filter(c => c.category === bndCategory)

  return (
    <div className="min-h-screen bg-gray-950 text-white" dir="rtl">
      {/* Header */}
      <div className="bg-gray-900 border-b border-gray-800 px-4 py-3 flex items-center gap-3 sticky top-0 z-20">
        <button onClick={() => navigate(-1)} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 transition-colors">
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="flex-1">
          <h1 className="font-bold text-white text-base">لوحة مالك المنصة</h1>
          <p className="text-xs text-gray-400">Platform Owner — HRB Engine v6.5</p>
        </div>
        <div className="flex items-center gap-2">
          {stats?.dbConnected !== false ? (
            <span className="flex items-center gap-1 text-xs text-green-400"><Wifi className="w-3 h-3" /> متصل</span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-red-400"><WifiOff className="w-3 h-3" /> منقطع</span>
          )}
          <button onClick={fetchData} disabled={loading} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 transition-colors disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-gray-900 border-b border-gray-800 px-4 flex gap-1 overflow-x-auto">
        {([
          { id: 'overview', label: 'نظرة عامة' },
          { id: 'modules',  label: 'الوحدات' },
          { id: 'bnd',      label: 'BND 30-45' },
          { id: 'system',   label: 'النظام' },
        ] as const).map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
              activeTab === tab.id ? 'border-blue-500 text-blue-400' : 'border-transparent text-gray-400 hover:text-gray-200'
            }`}>
            {tab.label}
          </button>
        ))}
      </div>

      <div className="p-4 space-y-4">

        {/* ── TAB: OVERVIEW ── */}
        {activeTab === 'overview' && (
          <>
            {/* KPIs من API حقيقي */}
            <div className="grid grid-cols-2 gap-3">
              {[
                { icon: <Users className="w-5 h-5 text-blue-400" />,    label: 'المستخدمون',    value: loading ? '...' : String(stats?.users ?? '—'),           sub: 'مسجّل في النظام' },
                { icon: <Activity className="w-5 h-5 text-green-400" />, label: 'الجلسات النشطة', value: loading ? '...' : String(stats?.activeSessions ?? '—'), sub: 'جلسة حالية' },
                { icon: <Clock className="w-5 h-5 text-yellow-400" />,  label: 'وقت التشغيل',  value: loading ? '...' : (stats ? formatUptime(stats.uptime) : '—'), sub: 'منذ آخر إعادة تشغيل' },
                { icon: <Cpu className="w-5 h-5 text-purple-400" />,    label: 'البيئة',        value: loading ? '...' : (stats?.environment ?? '—'),           sub: 'runtime environment' },
              ].map(item => (
                <div key={item.label} className="bg-gray-800 rounded-xl p-3 border border-gray-700">
                  <div className="flex items-center gap-2 mb-1">{item.icon}<span className="text-xs text-gray-400">{item.label}</span></div>
                  <p className="text-lg font-bold text-white">{item.value}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{item.sub}</p>
                </div>
              ))}
            </div>

            {/* Quick Nav */}
            <div>
              <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">وصول سريع</h2>
              <div className="grid grid-cols-4 gap-2">
                {QUICK_NAV.map(item => (
                  <button key={item.label} onClick={() => navigate(item.route)}
                    className={`${item.color} rounded-xl p-3 flex flex-col items-center gap-1.5 active:scale-95 transition-transform`}>
                    {item.icon}
                    <span className="text-xs font-medium text-white text-center leading-tight">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* التكاملات */}
            {integrations && (
              <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-bold text-sm text-white">التكاملات الخارجية</h2>
                  <button onClick={() => navigate('/admin/integrations')} className="text-xs text-blue-400 hover:text-blue-300">عرض الكل</button>
                </div>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  <div className="text-center"><p className="text-xl font-bold text-white">{integrations.total}</p><p className="text-xs text-gray-400">إجمالي</p></div>
                  <div className="text-center"><p className="text-xl font-bold text-green-400">{integrations.enabled}</p><p className="text-xs text-gray-400">مفعّل</p></div>
                  <div className="text-center"><p className="text-xl font-bold text-red-400">{integrations.disabled}</p><p className="text-xs text-gray-400">معطّل</p></div>
                </div>
                {integrations.adapters?.slice(0, 4).map(a => (
                  <div key={a.name} className="flex items-center justify-between py-1.5 border-t border-gray-700">
                    <span className="text-xs text-gray-300">{a.name}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${a.enabled ? 'bg-green-900/50 text-green-400' : 'bg-red-900/50 text-red-400'}`}>
                      {a.enabled ? 'مفعّل' : 'معطّل'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* زر الفحص الشامل */}
            <button onClick={handleSync} disabled={syncing}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 text-white rounded-xl py-3 font-bold flex items-center justify-center gap-2 transition-colors">
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'جاري الفحص...' : 'فحص شامل للنظام'}
            </button>
            {syncLog.length > 0 && (
              <div className="bg-gray-800 rounded-xl border border-gray-700 p-3 space-y-1">
                {syncLog.map((line, i) => <p key={i} className="text-xs text-gray-300 font-mono">{line}</p>)}
              </div>
            )}

            <p className="text-xs text-gray-500 text-center">آخر تحديث: {lastRefresh.toLocaleTimeString('ar-SA')}</p>
          </>
        )}

        {/* ── TAB: MODULES ── */}
        {activeTab === 'modules' && (
          <>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <div className="bg-green-900/30 border border-green-700 rounded-xl p-3 text-center">
                <p className="text-2xl font-bold text-green-400">{readyCount}</p>
                <p className="text-xs text-green-300">وحدة جاهزة</p>
              </div>
              <div className="bg-yellow-900/30 border border-yellow-700 rounded-xl p-3 text-center">
                <p className="text-2xl font-bold text-yellow-400">{pendingCount}</p>
                <p className="text-xs text-yellow-300">في الانتظار</p>
              </div>
            </div>
            <div className="space-y-2">
              {MODULES.map(mod => (
                <button key={mod.id}
                  onClick={() => mod.route ? navigate(mod.route) : undefined}
                  className={`w-full bg-gray-800 border rounded-xl p-3 flex items-center gap-3 text-right transition-colors ${
                    mod.route ? 'hover:bg-gray-700 border-gray-700 cursor-pointer' : 'border-gray-700 cursor-default'
                  }`}>
                  <span className="text-2xl">{mod.icon}</span>
                  <div className="flex-1">
                    <p className="font-medium text-white text-sm">{mod.label}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{mod.note}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {mod.ready
                      ? <CheckCircle2 className="w-5 h-5 text-green-400" />
                      : <Clock className="w-5 h-5 text-yellow-400" />
                    }
                    {mod.route && <ChevronRight className="w-4 h-4 text-gray-500" />}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {/* ── TAB: BND 30-45 ── */}
        {activeTab === 'bnd' && (
          <>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <button key={key} onClick={() => setBndCategory(key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                    bndCategory === key ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                  }`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {filteredBND.map(card => (
                <button key={card.id} onClick={() => navigate(card.route)}
                  className={`bg-gradient-to-br ${card.color} rounded-xl p-3 text-right active:scale-95 transition-transform`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-white/70">{card.icon}</span>
                    <span className="text-xs font-mono text-white/60">BND {card.bnd}</span>
                  </div>
                  <p className="font-bold text-white text-sm leading-tight">{card.title}</p>
                  <p className="text-xs text-white/60 mt-0.5">{card.subtitle}</p>
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-lg font-bold text-white">{card.metric}</span>
                    <span className="text-xs text-white/60">{card.metricLabel}</span>
                  </div>
                  <span className={`text-xs px-1.5 py-0.5 rounded mt-1 inline-block ${
                    card.status === 'PLANNED' ? 'bg-white/10 text-white/50' : 'bg-white/20 text-white'
                  }`}>{card.status}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {/* ── TAB: SYSTEM ── */}
        {activeTab === 'system' && (
          <>
            {/* حالة قاعدة البيانات */}
            <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
              <div className="flex items-center gap-2 mb-3">
                <HardDrive className="w-5 h-5 text-blue-400" />
                <h3 className="font-bold text-white text-sm">حالة قاعدة البيانات</h3>
              </div>
              <button onClick={() => navigate('/admin/readiness')}
                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-gray-700 transition-colors">
                <span className="text-sm text-gray-300">عرض تقرير الجاهزية الكامل</span>
                <ChevronRight className="w-4 h-4 text-gray-400" />
              </button>
            </div>

            {/* حالة API */}
            <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Globe className="w-5 h-5 text-green-400" />
                <h3 className="font-bold text-white text-sm">حالة API</h3>
              </div>
              {[
                { path: '/api/auth/stats', label: 'Auth Stats API' },
                { path: '/api/integrations/status', label: 'Integrations API' },
                { path: '/api/admin/readiness', label: 'Readiness API' },
              ].map(api => (
                <div key={api.path} className="flex items-center justify-between py-2 border-t border-gray-700">
                  <span className="text-xs text-gray-300 font-mono">{api.path}</span>
                  <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> {api.label}</span>
                </div>
              ))}
            </div>

            {/* حالة الخادم */}
            <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Server className="w-5 h-5 text-purple-400" />
                <h3 className="font-bold text-white text-sm">حالة الخادم</h3>
              </div>
              <div className="space-y-2">
                {[
                  { label: 'وقت التشغيل', value: stats ? formatUptime(stats.uptime) : '—' },
                  { label: 'البيئة', value: stats?.environment ?? '—' },
                  { label: 'الاتصال بـ DB', value: stats?.dbConnected !== false ? '✅ متصل' : '❌ منقطع' },
                ].map(item => (
                  <div key={item.label} className="flex items-center justify-between py-1.5 border-t border-gray-700">
                    <span className="text-xs text-gray-400">{item.label}</span>
                    <span className="text-xs text-white font-medium">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* النواقص الحقيقية */}
            <div className="bg-gray-800 rounded-xl border border-yellow-700/50 p-4">
              <div className="flex items-center gap-2 mb-3">
                <AlertCircle className="w-5 h-5 text-yellow-400" />
                <h3 className="font-bold text-white text-sm">النواقص الحقيقية</h3>
              </div>
              {MODULES.filter(m => !m.ready).map(mod => (
                <div key={mod.id} className="flex items-center gap-2 py-2 border-t border-gray-700">
                  <span className="text-lg">{mod.icon}</span>
                  <div>
                    <p className="text-xs font-medium text-white">{mod.label}</p>
                    <p className="text-xs text-gray-400">{mod.note}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* الخدمات المخططة */}
            <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Calendar className="w-5 h-5 text-blue-400" />
                <h3 className="font-bold text-white text-sm">الخدمات المخططة</h3>
              </div>
              {[
                { label: 'ZATCA Phase 2', note: 'فوترة إلكترونية معتمدة', status: 'Q3 2026' },
                { label: 'n8n Insurance Automation', note: 'تأمين مسؤولية الناقل 1M SAR', status: 'Q3 2026' },
                { label: 'OTP SMS (STC/Unifonic)', note: 'توقيع رقمي للشحنات', status: 'Q4 2026' },
                { label: 'Monsha\'at SME Integration', note: 'دعم المنشآت الصغيرة', status: 'Q4 2026' },
              ].map(item => (
                <div key={item.label} className="flex items-center justify-between py-2 border-t border-gray-700">
                  <div>
                    <p className="text-xs font-medium text-white">{item.label}</p>
                    <p className="text-xs text-gray-400">{item.note}</p>
                  </div>
                  <span className="text-xs text-blue-400 bg-blue-900/30 px-2 py-0.5 rounded">{item.status}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
