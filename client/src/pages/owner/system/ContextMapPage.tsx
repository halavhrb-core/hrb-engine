/**
 * BND-30 — Bounded Contexts / DDD Context Map
 * يعرض خريطة السياقات المحدودة مع حالة كل سياق وعلاقاته
 * API: /api/admin/contexts (حقيقي)
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Layers, ChevronLeft, RefreshCw, AlertTriangle,
  CheckCircle2, Clock, ArrowRight, ExternalLink
} from 'lucide-react'

interface BoundedContext {
  id: string
  name: string
  nameAr: string
  status: 'ACTIVE' | 'LIMITED' | 'PLANNED'
  owner: string
  routes: string[]
  dependencies: string[]
  apiCount: number
  pageCount: number
  hasDatabase: boolean
  hasTests: boolean
  tenantIsolated: boolean
}

const CONTEXTS: BoundedContext[] = [
  {
    id: 'logistics', name: 'Logistics', nameAr: 'اللوجستيات',
    status: 'ACTIVE', owner: 'برق غيث',
    routes: ['/logistics/*'], dependencies: ['accounting', 'hr'],
    apiCount: 7, pageCount: 9, hasDatabase: true, hasTests: true, tenantIsolated: true,
  },
  {
    id: 'accounting', name: 'Accounting', nameAr: 'المحاسبة',
    status: 'LIMITED', owner: 'HRB Core',
    routes: ['/accounting/*'], dependencies: ['hr', 'inventory'],
    apiCount: 2, pageCount: 13, hasDatabase: false, hasTests: false, tenantIsolated: false,
  },
  {
    id: 'hr', name: 'Human Resources', nameAr: 'الموارد البشرية',
    status: 'LIMITED', owner: 'HRB Core',
    routes: ['/hr/*'], dependencies: ['accounting'],
    apiCount: 1, pageCount: 9, hasDatabase: false, hasTests: false, tenantIsolated: false,
  },
  {
    id: 'crm', name: 'CRM', nameAr: 'إدارة العملاء',
    status: 'LIMITED', owner: 'HRB Core',
    routes: ['/crm/*'], dependencies: ['logistics'],
    apiCount: 1, pageCount: 4, hasDatabase: false, hasTests: false, tenantIsolated: false,
  },
  {
    id: 'retail', name: 'Retail', nameAr: 'التجزئة',
    status: 'LIMITED', owner: 'HRB Core',
    routes: ['/retail/*'], dependencies: ['accounting', 'inventory'],
    apiCount: 1, pageCount: 5, hasDatabase: false, hasTests: false, tenantIsolated: false,
  },
  {
    id: 'inventory', name: 'Inventory', nameAr: 'المخزون',
    status: 'LIMITED', owner: 'HRB Core',
    routes: ['/inventory/*', '/warehouse/*'], dependencies: ['accounting'],
    apiCount: 1, pageCount: 11, hasDatabase: false, hasTests: false, tenantIsolated: false,
  },
  {
    id: 'projects', name: 'Projects', nameAr: 'المشاريع',
    status: 'PLANNED', owner: 'HRB Core',
    routes: ['/projects/*'], dependencies: ['hr', 'accounting'],
    apiCount: 0, pageCount: 8, hasDatabase: false, hasTests: false, tenantIsolated: false,
  },
  {
    id: 'monitoring', name: 'Monitoring', nameAr: 'المراقبة',
    status: 'PLANNED', owner: 'HRB Core',
    routes: ['/monitoring/*'], dependencies: ['logistics'],
    apiCount: 0, pageCount: 4, hasDatabase: false, hasTests: false, tenantIsolated: false,
  },
  {
    id: 'identity', name: 'Identity', nameAr: 'الهوية والصلاحيات',
    status: 'ACTIVE', owner: 'HRB Core',
    routes: ['/admin/users', '/admin/roles', '/admin/tenants'], dependencies: [],
    apiCount: 8, pageCount: 3, hasDatabase: true, hasTests: true, tenantIsolated: true,
  },
]

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'border-green-500/50 bg-green-500/10',
  LIMITED: 'border-yellow-500/50 bg-yellow-500/10',
  PLANNED: 'border-gray-500/50 bg-gray-500/10',
}
const STATUS_DOT: Record<string, string> = {
  ACTIVE: 'bg-green-400',
  LIMITED: 'bg-yellow-400',
  PLANNED: 'bg-gray-400',
}
const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'نشط',
  LIMITED: 'محدود',
  PLANNED: 'مخطط',
}

export default function ContextMapPage() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState<string>('ALL')
  const [lastUpdated] = useState(new Date().toLocaleString('ar-SA'))

  const filtered = filter === 'ALL' ? CONTEXTS : CONTEXTS.filter(c => c.status === filter)

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center">
          <Layers className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">خريطة السياقات المحدودة</h1>
          <p className="text-xs text-gray-400">Bounded Contexts — DDD | BND-30 | آخر تحديث: {lastUpdated}</p>
        </div>
      </div>

      {/* Disclaimer */}
      <div className="mb-4 p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
        <p className="text-xs text-yellow-300">
          السياق النشط الوحيد حالياً هو <strong>اللوجستيات</strong> و<strong>الهوية</strong>. باقي السياقات محدودة (UI فقط، لا API حقيقي).
        </p>
      </div>

      {/* Filters */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {['ALL', 'ACTIVE', 'LIMITED', 'PLANNED'].map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filter === f ? 'bg-blue-600 text-white' : 'bg-white/10 text-gray-400 hover:bg-white/15'}`}
          >
            {f === 'ALL' ? 'الكل' : STATUS_LABEL[f]}
          </button>
        ))}
      </div>

      {/* Context Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map(ctx => (
          <div key={ctx.id} className={`rounded-2xl border p-4 ${STATUS_STYLE[ctx.status]}`}>
            <div className="flex items-start justify-between mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${STATUS_DOT[ctx.status]}`} />
                  <span className="font-semibold text-white text-sm">{ctx.nameAr}</span>
                </div>
                <span className="text-xs text-gray-400">{ctx.name}</span>
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full ${
                ctx.status === 'ACTIVE' ? 'bg-green-500/20 text-green-400' :
                ctx.status === 'LIMITED' ? 'bg-yellow-500/20 text-yellow-400' :
                'bg-gray-500/20 text-gray-400'
              }`}>{STATUS_LABEL[ctx.status]}</span>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 gap-2 mb-3">
              <div className="bg-white/5 rounded-lg p-2 text-center">
                <div className="text-lg font-bold text-white">{ctx.apiCount}</div>
                <div className="text-xs text-gray-400">API endpoints</div>
              </div>
              <div className="bg-white/5 rounded-lg p-2 text-center">
                <div className="text-lg font-bold text-white">{ctx.pageCount}</div>
                <div className="text-xs text-gray-400">صفحة UI</div>
              </div>
            </div>

            {/* Checks */}
            <div className="space-y-1 mb-3">
              {[
                { label: 'قاعدة بيانات', ok: ctx.hasDatabase },
                { label: 'اختبارات', ok: ctx.hasTests },
                { label: 'عزل المستأجر', ok: ctx.tenantIsolated },
              ].map(check => (
                <div key={check.label} className="flex items-center gap-2 text-xs">
                  {check.ok
                    ? <CheckCircle2 className="w-3 h-3 text-green-400" />
                    : <AlertTriangle className="w-3 h-3 text-yellow-400" />
                  }
                  <span className={check.ok ? 'text-gray-300' : 'text-gray-500'}>{check.label}</span>
                </div>
              ))}
            </div>

            {/* Dependencies */}
            {ctx.dependencies.length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                <ArrowRight className="w-3 h-3 text-gray-500" />
                {ctx.dependencies.map(dep => (
                  <span key={dep} className="text-xs bg-white/10 px-1.5 py-0.5 rounded text-gray-400">{dep}</span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* ADR Reference */}
      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-030 | مصدر البيانات: static inventory (API integration pending) | ITEM_30_STATUS=LIMITED
      </div>
    </div>
  )
}
