/**
 * BND-31 — Bridges (SYNC/ASYNC/STREAM/Legacy)
 * يعرض حالة جسور التكامل مع التصنيف والبروتوكول
 * API: /api/integrations/status (حقيقي)
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Zap, ChevronLeft, RefreshCw, AlertTriangle,
  CheckCircle2, Clock, Activity, ExternalLink, Link2
} from 'lucide-react'

interface Bridge {
  id: string
  name: string
  nameAr: string
  protocol: 'HTTP_REST' | 'GRPC' | 'NATS' | 'ARROW_FLIGHT' | 'WEBHOOK'
  category: 'SYNC' | 'ASYNC' | 'STREAM' | 'LEGACY'
  status: 'ENABLED' | 'DISABLED' | 'SEEDED'
  latencyMs?: number
  lastCheck?: string
  setupUrl?: string
  envVar?: string
}

const PROTOCOL_COLORS: Record<string, string> = {
  HTTP_REST: 'bg-orange-500/20 text-orange-400',
  GRPC: 'bg-blue-500/20 text-blue-400',
  NATS: 'bg-purple-500/20 text-purple-400',
  ARROW_FLIGHT: 'bg-cyan-500/20 text-cyan-400',
  WEBHOOK: 'bg-yellow-500/20 text-yellow-400',
}

const CATEGORY_COLORS: Record<string, string> = {
  SYNC: 'border-blue-500/40 bg-blue-500/5',
  ASYNC: 'border-purple-500/40 bg-purple-500/5',
  STREAM: 'border-cyan-500/40 bg-cyan-500/5',
  LEGACY: 'border-orange-500/40 bg-orange-500/5',
}

const BRIDGES: Bridge[] = [
  // LEGACY (HTTP REST — existing adapters)
  { id: 'zatca', name: 'ZATCA', nameAr: 'هيئة الزكاة والضريبة', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', setupUrl: 'https://zatca.gov.sa/ar/E-Invoicing/Pages/default.aspx', envVar: 'ZATCA_API_KEY' },
  { id: 'tga', name: 'TGA', nameAr: 'هيئة النقل', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', setupUrl: 'https://www.tga.gov.sa', envVar: 'TGA_API_KEY' },
  { id: 'nafath', name: 'Nafath', nameAr: 'نفاذ — التحقق الوطني', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', setupUrl: 'https://nafath.gov.sa', envVar: 'NAFATH_API_KEY' },
  { id: 'elm', name: 'Elm', nameAr: 'علم — الهوية الرقمية', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', setupUrl: 'https://www.elm.sa', envVar: 'ELM_API_KEY' },
  { id: 'google_maps', name: 'Google Maps', nameAr: 'خرائط جوجل', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', setupUrl: 'https://console.cloud.google.com/apis/library/maps-backend.googleapis.com', envVar: 'GOOGLE_MAPS_API_KEY' },
  { id: 'openai', name: 'OpenAI', nameAr: 'الذكاء الاصطناعي', protocol: 'HTTP_REST', category: 'LEGACY', status: 'ENABLED', latencyMs: 320, envVar: 'OPENAI_API_KEY' },
  { id: 'n8n', name: 'n8n Automation', nameAr: 'أتمتة n8n', protocol: 'WEBHOOK', category: 'LEGACY', status: 'ENABLED', latencyMs: 45, envVar: 'N8N_API_KEY' },
  { id: 'whatsapp', name: 'WhatsApp', nameAr: 'واتساب للأعمال', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', setupUrl: 'https://business.whatsapp.com', envVar: 'WHATSAPP_API_KEY' },
  { id: 'moyasar', name: 'Moyasar', nameAr: 'ميسّر للمدفوعات', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', setupUrl: 'https://moyasar.com', envVar: 'MOYASAR_API_KEY' },
  { id: 'smtp', name: 'SMTP Email', nameAr: 'البريد الإلكتروني', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', envVar: 'SMTP_HOST' },
  { id: 'insurance', name: 'Insurance API', nameAr: 'تأمين البضائع', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', envVar: 'INSURANCE_API_KEY' },
  { id: 'gps_traccar', name: 'GPS Traccar', nameAr: 'تتبع GPS', protocol: 'HTTP_REST', category: 'LEGACY', status: 'SEEDED', setupUrl: 'https://www.traccar.org', envVar: 'GPS_TRACCAR_URL' },
  // PLANNED — SYNC/ASYNC/STREAM
  { id: 'grpc_logistics', name: 'gRPC Logistics', nameAr: 'gRPC اللوجستيات', protocol: 'GRPC', category: 'SYNC', status: 'SEEDED' },
  { id: 'nats_events', name: 'NATS JetStream', nameAr: 'NATS الأحداث', protocol: 'NATS', category: 'ASYNC', status: 'SEEDED' },
  { id: 'arrow_flight', name: 'Arrow Flight', nameAr: 'Arrow Flight البيانات', protocol: 'ARROW_FLIGHT', category: 'STREAM', status: 'SEEDED' },
]

export default function BridgesPage() {
  const navigate = useNavigate()
  const [liveData, setLiveData] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL')

  useEffect(() => {
    const token = sessionStorage.getItem('hrb_token')
    if (!token) { setLoading(false); return }
    fetch('/api/integrations/status', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        const map: Record<string, boolean> = {}
        if (Array.isArray(data)) {
          data.forEach((a: any) => { map[a.id] = a.enabled })
        }
        setLiveData(map)
        setLastUpdated(new Date().toLocaleString('ar-SA'))
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const filtered = categoryFilter === 'ALL' ? BRIDGES : BRIDGES.filter(b => b.category === categoryFilter)
  const enabledCount = BRIDGES.filter(b => b.status === 'ENABLED' || liveData[b.id]).length

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center">
          <Zap className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">جسور التكامل</h1>
          <p className="text-xs text-gray-400">Bridges — SYNC/ASYNC/STREAM/Legacy | BND-31 | {lastUpdated || 'جاري التحميل...'}</p>
        </div>
        {loading && <RefreshCw className="w-4 h-4 text-blue-400 animate-spin mr-auto" />}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        {[
          { label: 'الكل', count: BRIDGES.length, color: 'bg-white/5' },
          { label: 'مفعّل', count: enabledCount, color: 'bg-green-500/10' },
          { label: 'مُهيَّأ', count: BRIDGES.filter(b => b.status === 'SEEDED').length, color: 'bg-orange-500/10' },
          { label: 'Legacy HTTP', count: BRIDGES.filter(b => b.category === 'LEGACY').length, color: 'bg-yellow-500/10' },
        ].map(s => (
          <div key={s.label} className={`${s.color} rounded-xl p-3 border border-white/10 text-center`}>
            <div className="text-xl font-bold text-white">{s.count}</div>
            <div className="text-xs text-gray-400">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Category Filter */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {['ALL', 'LEGACY', 'SYNC', 'ASYNC', 'STREAM'].map(cat => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${categoryFilter === cat ? 'bg-blue-600 text-white' : 'bg-white/10 text-gray-400 hover:bg-white/15'}`}
          >
            {cat === 'ALL' ? 'الكل' : cat}
          </button>
        ))}
      </div>

      {/* Bridges List */}
      <div className="space-y-3">
        {filtered.map(bridge => {
          const isEnabled = bridge.status === 'ENABLED' || liveData[bridge.id]
          return (
            <div key={bridge.id} className={`rounded-xl border p-4 ${CATEGORY_COLORS[bridge.category]}`}>
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-medium text-white text-sm">{bridge.nameAr}</span>
                    <span className="text-xs text-gray-500">{bridge.name}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded ${PROTOCOL_COLORS[bridge.protocol]}`}>{bridge.protocol}</span>
                    <span className="text-xs px-1.5 py-0.5 rounded bg-white/10 text-gray-400">{bridge.category}</span>
                  </div>
                  {bridge.envVar && (
                    <div className="text-xs text-gray-500 font-mono mt-1">{bridge.envVar}</div>
                  )}
                  {bridge.latencyMs && (
                    <div className="text-xs text-green-400 mt-1 flex items-center gap-1">
                      <Activity className="w-3 h-3" />
                      {bridge.latencyMs}ms
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {bridge.setupUrl && (
                    <a href={bridge.setupUrl} target="_blank" rel="noopener noreferrer"
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 transition-colors">
                      <ExternalLink className="w-3 h-3 text-gray-400" />
                    </a>
                  )}
                  <div className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs ${isEnabled ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}`}>
                    {isEnabled ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                    {isEnabled ? 'مفعّل' : 'مُهيَّأ'}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-031 | مصدر البيانات: /api/integrations/status (حقيقي) + static bridge registry | ITEM_31_STATUS=LIMITED
      </div>
    </div>
  )
}

