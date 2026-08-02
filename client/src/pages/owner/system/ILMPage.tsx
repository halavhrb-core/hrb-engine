/**
 * BND-37 — ILM Bridge (Institutional Living Memory)
 * الجدول الزمني السببي للقرارات والأحداث
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Brain, ChevronLeft, Search, Link2, ArrowRight, Calendar, User, Building2 } from 'lucide-react'

interface ILMRecord {
  id: string
  type: 'DECISION' | 'EVENT' | 'STATE_CHANGE'
  title: string
  titleEn: string
  actor: string
  tenant: string
  timestamp: string
  reason: string
  priorState: string
  resultingState: string
  causalLinks: string[]
  evidence: string[]
  context: string
}

const MOCK_ILM: ILMRecord[] = [
  {
    id: '1', type: 'DECISION',
    title: 'تفعيل صلاحيات admin لـ ferad', titleEn: 'Admin RBAC Activation',
    actor: 'system', tenant: 'halavhrb',
    timestamp: '2026-08-02T07:00:00Z',
    reason: 'جدول role_permissions كان فارغاً — تم إدراج admin=["*"]',
    priorState: 'permissions=[]', resultingState: 'permissions=["*"]',
    causalLinks: ['EVD-2026-0002'], evidence: ['RBAC-001'],
    context: 'identity',
  },
  {
    id: '2', type: 'EVENT',
    title: 'إنشاء 150 شحنة في قاعدة البيانات', titleEn: 'Shipments Seeded',
    actor: 'system', tenant: 'halavhrb',
    timestamp: '2026-07-31T08:00:00Z',
    reason: 'حقن بيانات تجريبية لاختبار المنصة',
    priorState: 'shipments=0', resultingState: 'shipments=150',
    causalLinks: [], evidence: ['SEED-001'],
    context: 'logistics',
  },
  {
    id: '3', type: 'STATE_CHANGE',
    title: 'ترقية المنصة إلى WebDev دائم', titleEn: 'Platform Migration to WebDev',
    actor: 'ferad@halavhrb.com', tenant: 'halavhrb',
    timestamp: '2026-07-31T08:41:00Z',
    reason: 'الرابط المؤقت لا يدعم النشر الدائم',
    priorState: 'hrb-engine-phase3 (sandbox)', resultingState: 'hrb-platform (WebDev permanent)',
    causalLinks: ['EVD-2026-0001'], evidence: ['DEPLOY-001'],
    context: 'infrastructure',
  },
]

const TYPE_STYLE: Record<string, string> = {
  DECISION: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  EVENT: 'bg-green-500/20 text-green-400 border-green-500/30',
  STATE_CHANGE: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
}
const TYPE_LABEL: Record<string, string> = {
  DECISION: 'قرار',
  EVENT: 'حدث',
  STATE_CHANGE: 'تغيير حالة',
}

export default function ILMPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [contextFilter, setContextFilter] = useState('ALL')

  const contexts = ['ALL', ...Array.from(new Set(MOCK_ILM.map(r => r.context)))]
  const filtered = MOCK_ILM.filter(r =>
    (contextFilter === 'ALL' || r.context === contextFilter) &&
    (search === '' || r.title.includes(search) || r.reason.includes(search))
  )

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-violet-700 flex items-center justify-center"><Brain className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">الذاكرة المؤسسية الحية</h1>
          <p className="text-xs text-gray-400">ILM — Causal Timeline | BND-37</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {contexts.map(ctx => (
          <button key={ctx} onClick={() => setContextFilter(ctx)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${contextFilter === ctx ? 'bg-blue-600 text-white' : 'bg-white/10 text-gray-400 hover:bg-white/15'}`}>
            {ctx === 'ALL' ? 'الكل' : ctx}
          </button>
        ))}
      </div>

      <div className="relative mb-4">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input type="text" placeholder="بحث في الذاكرة المؤسسية..." value={search} onChange={e => setSearch(e.target.value)}
          className="w-full bg-white/5 border border-white/10 rounded-xl pr-10 pl-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500/50" />
      </div>

      {/* Causal Timeline */}
      <div className="relative">
        <div className="absolute right-6 top-0 bottom-0 w-px bg-white/10" />
        <div className="space-y-4">
          {filtered.map(record => (
            <div key={record.id} className="relative pr-14">
              <div className="absolute right-4 top-4 w-4 h-4 rounded-full bg-blue-500 border-2 border-blue-400" />
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-medium text-white text-sm">{record.title}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded border ${TYPE_STYLE[record.type]}`}>{TYPE_LABEL[record.type]}</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-400 flex-wrap">
                      <span className="flex items-center gap-1"><User className="w-3 h-3" />{record.actor}</span>
                      <span className="flex items-center gap-1"><Building2 className="w-3 h-3" />{record.tenant}</span>
                      <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{new Date(record.timestamp).toLocaleString('ar-SA')}</span>
                    </div>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-white/10 text-gray-400">{record.context}</span>
                </div>

                {/* Why? */}
                <div className="mt-2 p-2 rounded-lg bg-blue-500/10 border border-blue-500/20">
                  <p className="text-xs text-blue-300"><span className="font-semibold">لماذا حدث هذا؟</span> {record.reason}</p>
                </div>

                {/* State Change */}
                <div className="mt-2 flex items-center gap-2 text-xs text-gray-400 flex-wrap">
                  <span className="bg-red-500/10 px-2 py-0.5 rounded text-red-400">{record.priorState}</span>
                  <ArrowRight className="w-3 h-3" />
                  <span className="bg-green-500/10 px-2 py-0.5 rounded text-green-400">{record.resultingState}</span>
                </div>

                {/* Causal Links */}
                {record.causalLinks.length > 0 && (
                  <div className="mt-2 flex items-center gap-1 flex-wrap">
                    <Link2 className="w-3 h-3 text-gray-500" />
                    {record.causalLinks.map(link => (
                      <span key={link} className="text-xs font-mono bg-white/10 px-1.5 py-0.5 rounded text-gray-400">{link}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-037 | مصدر البيانات: static records (ILM DB table pending) | ITEM_37_STATUS=LIMITED
        <br />ملاحظة: Vector clock وEBF/PRI تتطلب CLAUDE_TASK_5 للتنفيذ الكامل.
      </div>
    </div>
  )
}

