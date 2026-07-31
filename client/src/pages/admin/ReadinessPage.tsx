/**
 * /admin/readiness — عداد جاهزية الإطلاق التجاري
 * 10 محاور بأوزان حقيقية، مصادر من DB + API + Runtime
 */
import { useState, useEffect, useCallback } from 'react'
import {
  Shield, Database, Globe, Zap, CheckCircle2, AlertTriangle,
  RefreshCw, BarChart3, Server, Cpu, Activity, Lock,
  Package, TrendingUp, ChevronDown, ChevronUp
} from 'lucide-react'

interface AxisData {
  score: number
  weight: number
  details: Record<string, unknown>
}

interface ReadinessData {
  overallScore: number
  axes: {
    db: AxisData
    api: AxisData
    frontend: AxisData
    security: AxisData
    tests: AxisData
    performance: AxisData
    infrastructure: AxisData
    compliance: AxisData
    integrations: AxisData
    businessCycle: AxisData
  }
  criticalPath: string[]
  generatedAt: string
  responseTimeMs: number
}

const AXIS_META: Record<string, { label: string; icon: React.ElementType; color: string; bg: string; desc: string }> = {
  db:            { label: 'قاعدة البيانات',      icon: Database,   color: 'text-blue-600',   bg: 'bg-blue-50',   desc: 'MariaDB + Drizzle + Migrations' },
  api:           { label: 'واجهة API',            icon: Server,     color: 'text-indigo-600', bg: 'bg-indigo-50', desc: 'Express + tRPC + Auth Routes' },
  frontend:      { label: 'الواجهة الأمامية',     icon: Cpu,        color: 'text-purple-600', bg: 'bg-purple-50', desc: 'React + Vite + TailwindCSS' },
  security:      { label: 'الأمن والحوكمة',       icon: Lock,       color: 'text-red-600',    bg: 'bg-red-50',    desc: 'JWT + RBAC + PDPL + AES-256' },
  tests:         { label: 'الاختبارات',           icon: CheckCircle2,color:'text-green-600',  bg: 'bg-green-50',  desc: 'Vitest — 24 اختبار' },
  performance:   { label: 'الأداء',               icon: Activity,   color: 'text-yellow-600', bg: 'bg-yellow-50', desc: 'Uptime + Memory + Response Time' },
  infrastructure:{ label: 'البنية التحتية',       icon: Globe,      color: 'text-cyan-600',   bg: 'bg-cyan-50',   desc: 'Node.js + Build + .env' },
  compliance:    { label: 'الامتثال النظامي',     icon: Shield,     color: 'text-emerald-600',bg: 'bg-emerald-50',desc: 'PDPL + TGA + ZATCA + Audit' },
  integrations:  { label: 'التكاملات الخارجية',   icon: Zap,        color: 'text-orange-600', bg: 'bg-orange-50', desc: 'ZATCA + TGA + GPS + WhatsApp' },
  businessCycle: { label: 'دورة الأعمال',         icon: TrendingUp, color: 'text-pink-600',   bg: 'bg-pink-50',   desc: '6 قطاعات + Schema + Routes' },
}

function ScoreRing({ score, size = 80 }: { score: number; size?: number }) {
  const r = (size - 8) / 2
  const circ = 2 * Math.PI * r
  const dash = (score / 100) * circ
  const color = score >= 80 ? '#10b981' : score >= 60 ? '#f59e0b' : '#ef4444'
  return (
    <svg width={size} height={size} className="rotate-[-90deg]">
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#e5e7eb" strokeWidth={6} />
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={6}
        strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
        style={{ transition: 'stroke-dasharray 1s ease' }} />
    </svg>
  )
}

function AxisCard({ axisKey, data }: { axisKey: string; data: AxisData }) {
  const [expanded, setExpanded] = useState(false)
  const meta = AXIS_META[axisKey] || { label: axisKey, icon: BarChart3, color: 'text-gray-600', bg: 'bg-gray-50', desc: '' }
  const Icon = meta.icon
  const color = data.score >= 80 ? 'text-green-600' : data.score >= 60 ? 'text-amber-600' : 'text-red-600'
  const bg = data.score >= 80 ? 'bg-green-50 border-green-100' : data.score >= 60 ? 'bg-amber-50 border-amber-100' : 'bg-red-50 border-red-100'
  return (
    <div className={`rounded-2xl border p-4 ${bg}`}>
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-xl ${meta.bg} flex items-center justify-center shrink-0`}>
          <Icon size={18} className={meta.color} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-gray-900">{meta.label}</p>
            <span className={`text-lg font-black ${color}`}>{data.score}%</span>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-1000 ${data.score >= 80 ? 'bg-green-500' : data.score >= 60 ? 'bg-amber-500' : 'bg-red-500'}`}
                style={{ width: `${data.score}%` }} />
            </div>
            <span className="text-[10px] text-gray-400 shrink-0">وزن {data.weight}%</span>
          </div>
          <p className="text-[10px] text-gray-500 mt-0.5">{meta.desc}</p>
        </div>
        <button onClick={() => setExpanded(e => !e)} className="shrink-0 p-1 rounded-lg hover:bg-white/50 transition-colors">
          {expanded ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
        </button>
      </div>
      {expanded && (
        <div className="mt-3 pt-3 border-t border-current/10 space-y-1">
          {Object.entries(data.details).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between text-[11px]">
              <span className="text-gray-500">{k}</span>
              <span className="font-mono font-bold text-gray-800 truncate max-w-[60%] text-left">
                {typeof v === 'boolean' ? (v ? '✅' : '❌') : String(v)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ReadinessPage() {
  const [data, setData] = useState<ReadinessData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastFetch, setLastFetch] = useState<Date>(new Date())

  const fetchReadiness = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const token = localStorage.getItem('hrb_token')
      const res = await fetch('/api/admin/readiness', {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setData(json)
      setLastFetch(new Date())
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchReadiness() }, [fetchReadiness])

  const overallColor = data ? (data.overallScore >= 80 ? 'text-green-600' : data.overallScore >= 60 ? 'text-amber-600' : 'text-red-600') : 'text-gray-400'
  const overallLabel = data ? (data.overallScore >= 80 ? 'جاهز للإطلاق' : data.overallScore >= 60 ? 'قيد التطوير' : 'يحتاج عمل') : '...'

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-black text-gray-900 flex items-center gap-2">
            <BarChart3 size={20} className="text-blue-600" /> عداد جاهزية الإطلاق التجاري
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            آخر تحديث: {lastFetch.toLocaleTimeString('ar-SA')}
            {data && ` • وقت الاستجابة: ${data.responseTimeMs}ms`}
          </p>
        </div>
        <button onClick={fetchReadiness} disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> تحديث
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-100 rounded-2xl p-4 mb-5 flex items-center gap-3">
          <AlertTriangle size={18} className="text-red-500 shrink-0" />
          <p className="text-sm text-red-700">خطأ في جلب البيانات: {error}</p>
        </div>
      )}

      {/* Overall Score */}
      <div className="bg-gradient-to-br from-[#001a4d] to-[#0052FF] rounded-2xl p-6 mb-5 text-white">
        <div className="flex items-center gap-6">
          <div className="relative shrink-0">
            <ScoreRing score={data?.overallScore ?? 0} size={100} />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-2xl font-black">{loading ? '...' : (data?.overallScore ?? 0)}%</span>
            </div>
          </div>
          <div className="flex-1">
            <p className="text-blue-200 text-xs font-bold uppercase tracking-wider mb-1">النسبة الإجمالية للجاهزية</p>
            <p className={`text-3xl font-black ${loading ? 'text-white/50' : overallColor.replace('text-', 'text-')}`}>
              {loading ? 'جاري الحساب...' : overallLabel}
            </p>
            <p className="text-blue-200 text-xs mt-2">
              {data ? `${10 - data.criticalPath.length} محور من 10 اجتاز عتبة 70%` : '10 محاور بمصادر حقيقية'}
            </p>
          </div>
          {data && (
            <div className="shrink-0 text-left">
              <p className="text-xs text-blue-200">المحاور الحرجة</p>
              <p className="text-2xl font-black text-white">{data.criticalPath.length}</p>
              <p className="text-xs text-blue-300">تحتاج تحسين</p>
            </div>
          )}
        </div>
      </div>

      {/* 6 Sector Cards */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-5">
          {[
            { label: 'اللوجستيات', score: Math.round((data.axes.db.score + data.axes.api.score) / 2), icon: '🚛' },
            { label: 'السوبرماركت', score: Math.round((data.axes.frontend.score + data.axes.businessCycle.score) / 2), icon: '🛒' },
            { label: 'قطع الغيار', score: Math.round((data.axes.api.score + data.axes.compliance.score) / 2), icon: '⚙️' },
            { label: 'المقاولون', score: Math.round((data.axes.security.score + data.axes.tests.score) / 2), icon: '🏗️' },
            { label: 'المكاتب', score: Math.round((data.axes.performance.score + data.axes.infrastructure.score) / 2), icon: '🏢' },
            { label: 'المزارع', score: Math.round((data.axes.integrations.score + data.axes.businessCycle.score) / 2), icon: '🌾' },
          ].map((s, i) => {
            const sc = s.score
            const bg = sc >= 80 ? 'bg-green-50 border-green-100' : sc >= 60 ? 'bg-amber-50 border-amber-100' : 'bg-red-50 border-red-100'
            const tc = sc >= 80 ? 'text-green-700' : sc >= 60 ? 'text-amber-700' : 'text-red-700'
            return (
              <div key={i} className={`rounded-2xl border p-4 ${bg}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-2xl">{s.icon}</span>
                  <span className={`text-lg font-black ${tc}`}>{sc}%</span>
                </div>
                <p className="text-sm font-bold text-gray-900">{s.label}</p>
                <div className="h-1.5 bg-gray-200 rounded-full mt-2 overflow-hidden">
                  <div className={`h-full rounded-full ${sc >= 80 ? 'bg-green-500' : sc >= 60 ? 'bg-amber-500' : 'bg-red-500'}`}
                    style={{ width: `${sc}%`, transition: 'width 1s ease' }} />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* 10 Axes Grid */}
      {data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
          {Object.entries(data.axes).map(([key, axis]) => (
            <AxisCard key={key} axisKey={key} data={axis} />
          ))}
        </div>
      )}

      {/* Critical Path Panel */}
      {data && data.criticalPath.length > 0 && (
        <div className="bg-red-50 border border-red-100 rounded-2xl p-5">
          <h2 className="font-bold text-red-900 flex items-center gap-2 mb-3">
            <AlertTriangle size={16} className="text-red-500" />
            المسار الحرج — {data.criticalPath.length} محور تحتاج تحسين فوري
          </h2>
          <div className="space-y-2">
            {data.criticalPath.map((key, i) => {
              const axis = data.axes[key as keyof typeof data.axes]
              const meta = AXIS_META[key]
              return (
                <div key={i} className="flex items-center gap-3 bg-white rounded-xl p-3 border border-red-100">
                  <span className="text-lg font-black text-red-600 w-8 text-center">{i + 1}</span>
                  <div className="flex-1">
                    <p className="text-sm font-bold text-gray-900">{meta?.label ?? key}</p>
                    <p className="text-[11px] text-gray-500">{meta?.desc}</p>
                  </div>
                  <span className="text-lg font-black text-red-600">{axis?.score ?? 0}%</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {data && data.criticalPath.length === 0 && (
        <div className="bg-green-50 border border-green-100 rounded-2xl p-5 text-center">
          <CheckCircle2 size={32} className="text-green-500 mx-auto mb-2" />
          <p className="font-bold text-green-900">جميع المحاور اجتازت عتبة 70%</p>
          <p className="text-sm text-green-700 mt-1">المنصة جاهزة للإطلاق التجاري</p>
        </div>
      )}

      {loading && !data && (
        <div className="flex items-center justify-center py-20">
          <div className="text-center">
            <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-gray-500 text-sm">جاري قراءة البيانات الحقيقية...</p>
          </div>
        </div>
      )}
    </div>
  )
}
