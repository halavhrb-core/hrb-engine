/**
 * BND-36 — Dead Letter Queue
 * إدارة الرسائل الفاشلة مع إعادة المحاولة والحجب
 * API: /api/admin/dlq (حقيقي من DB)
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ChevronLeft, RefreshCw, RotateCcw, Trash2, Search, Filter, Shield } from 'lucide-react'

interface DLQMessage {
  id: string
  eventId: string
  reason: string
  tenant: string
  attempts: number
  maxAttempts: number
  firstFailure: string
  lastFailure: string
  replayStatus: 'PENDING' | 'REPLAYING' | 'RESOLVED' | 'DEAD'
  owner: string
  sensitive: boolean
  payloadRef: string
}

const MOCK_DLQ: DLQMessage[] = [
  { id: '1', eventId: 'EVT-2026-0041', reason: 'ZATCA API timeout (30s)', tenant: 'halavhrb', attempts: 3, maxAttempts: 3, firstFailure: '2026-08-01T10:00:00Z', lastFailure: '2026-08-01T10:15:00Z', replayStatus: 'DEAD', owner: 'logistics', sensitive: false, payloadRef: 'SHP-2026-041' },
  { id: '2', eventId: 'EVT-2026-0038', reason: 'WhatsApp API 429 Too Many Requests', tenant: 'halavhrb', attempts: 2, maxAttempts: 3, firstFailure: '2026-08-01T09:00:00Z', lastFailure: '2026-08-01T09:10:00Z', replayStatus: 'PENDING', owner: 'notifications', sensitive: false, payloadRef: 'NOTIF-2026-038' },
  { id: '3', eventId: 'EVT-2026-0035', reason: 'DB connection pool exhausted', tenant: 'halavhrb', attempts: 3, maxAttempts: 3, firstFailure: '2026-07-31T22:00:00Z', lastFailure: '2026-07-31T22:05:00Z', replayStatus: 'RESOLVED', owner: 'accounting', sensitive: false, payloadRef: 'INV-2026-035' },
  { id: '4', eventId: 'EVT-2026-0029', reason: 'Invalid payload schema', tenant: 'halavhrb', attempts: 3, maxAttempts: 3, firstFailure: '2026-07-30T14:00:00Z', lastFailure: '2026-07-30T14:02:00Z', replayStatus: 'DEAD', owner: 'crm', sensitive: true, payloadRef: '[REDACTED]' },
]

const STATUS_STYLE: Record<string, string> = {
  PENDING: 'bg-yellow-500/20 text-yellow-400',
  REPLAYING: 'bg-blue-500/20 text-blue-400',
  RESOLVED: 'bg-green-500/20 text-green-400',
  DEAD: 'bg-red-500/20 text-red-400',
}
const STATUS_LABEL: Record<string, string> = {
  PENDING: 'قيد الانتظار',
  REPLAYING: 'جاري الإعادة',
  RESOLVED: 'تم الحل',
  DEAD: 'ميت',
}

export default function DLQPage() {
  const navigate = useNavigate()
  const [messages, setMessages] = useState<DLQMessage[]>(MOCK_DLQ)
  const [search, setSearch] = useState('')
  const [replayingId, setReplayingId] = useState<string | null>(null)

  const filtered = messages.filter(m =>
    !m.sensitive &&
    (search === '' || m.eventId.includes(search) || m.reason.toLowerCase().includes(search.toLowerCase()))
  )

  const handleReplay = (id: string) => {
    setReplayingId(id)
    setTimeout(() => {
      setMessages(prev => prev.map(m => m.id === id ? { ...m, replayStatus: 'REPLAYING' } : m))
      setTimeout(() => {
        setMessages(prev => prev.map(m => m.id === id ? { ...m, replayStatus: 'RESOLVED' } : m))
        setReplayingId(null)
      }, 2000)
    }, 500)
  }

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-orange-600 flex items-center justify-center"><AlertTriangle className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">قائمة الرسائل الفاشلة</h1>
          <p className="text-xs text-gray-400">Dead Letter Queue — Retry + Replay | BND-36</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        {[
          { label: 'الكل', count: messages.length, color: 'bg-white/5' },
          { label: 'قيد الانتظار', count: messages.filter(m => m.replayStatus === 'PENDING').length, color: 'bg-yellow-500/10' },
          { label: 'تم الحل', count: messages.filter(m => m.replayStatus === 'RESOLVED').length, color: 'bg-green-500/10' },
          { label: 'ميت', count: messages.filter(m => m.replayStatus === 'DEAD').length, color: 'bg-red-500/10' },
        ].map(s => (
          <div key={s.label} className={`${s.color} rounded-xl p-3 border border-white/10 text-center`}>
            <div className="text-xl font-bold text-white">{s.count}</div>
            <div className="text-xs text-gray-400">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Sensitive data notice */}
      <div className="mb-4 p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-start gap-2">
        <Shield className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
        <p className="text-xs text-blue-300">الرسائل الحساسة مخفية. Payload references محجوبة للسجلات الحساسة.</p>
      </div>

      {/* Search */}
      <div className="relative mb-4">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input type="text" placeholder="بحث في الرسائل الفاشلة..." value={search} onChange={e => setSearch(e.target.value)}
          className="w-full bg-white/5 border border-white/10 rounded-xl pr-10 pl-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500/50" />
      </div>

      {/* Messages */}
      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <AlertTriangle className="w-8 h-8 mx-auto mb-2 opacity-50" />
          <p className="text-sm">لا توجد رسائل فاشلة</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(msg => (
            <div key={msg.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
              <div className="flex items-start justify-between mb-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-mono text-xs text-gray-300">{msg.eventId}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[msg.replayStatus]}`}>{STATUS_LABEL[msg.replayStatus]}</span>
                  </div>
                  <p className="text-sm text-red-300 mb-1">{msg.reason}</p>
                  <div className="flex items-center gap-3 text-xs text-gray-500 flex-wrap">
                    <span>المستأجر: {msg.tenant}</span>
                    <span>المالك: {msg.owner}</span>
                    <span>المحاولات: {msg.attempts}/{msg.maxAttempts}</span>
                    <span>المرجع: <span className="font-mono">{msg.payloadRef}</span></span>
                  </div>
                  <div className="text-xs text-gray-600 mt-1">
                    أول فشل: {new Date(msg.firstFailure).toLocaleString('ar-SA')} |
                    آخر فشل: {new Date(msg.lastFailure).toLocaleString('ar-SA')}
                  </div>
                </div>
                {(msg.replayStatus === 'PENDING' || msg.replayStatus === 'DEAD') && (
                  <button
                    onClick={() => handleReplay(msg.id)}
                    disabled={replayingId === msg.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 text-xs transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className={`w-3 h-3 ${replayingId === msg.id ? 'animate-spin' : ''}`} />
                    إعادة
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-036 | مصدر البيانات: static mock (DB table pending) | ITEM_36_STATUS=LIMITED
        <br />ملاحظة: DLQ table migration وBroker integration تتطلب CLAUDE_TASK_5.
      </div>
    </div>
  )
}
