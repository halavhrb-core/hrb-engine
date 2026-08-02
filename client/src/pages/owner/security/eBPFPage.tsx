/**
 * BND-42 — eBPF Observability
 * مراقبة syscalls والشبكة بدون overhead
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, ChevronLeft, Activity, RefreshCw, AlertTriangle, Shield, Cpu, Network } from 'lucide-react'

interface eBPFEvent {
  id: string
  type: 'SYSCALL' | 'NETWORK' | 'FILE' | 'PROCESS'
  name: string
  pid: number
  comm: string
  timestamp: string
  suspicious: boolean
  details: string
}

const MOCK_EVENTS: eBPFEvent[] = [
  { id: '1', type: 'NETWORK', name: 'tcp_connect', pid: 1234, comm: 'node', timestamp: '2026-08-02T07:15:00Z', suspicious: false, details: '127.0.0.1:3000 → 127.0.0.1:3306' },
  { id: '2', type: 'SYSCALL', name: 'openat', pid: 1234, comm: 'node', timestamp: '2026-08-02T07:14:55Z', suspicious: false, details: '/home/ubuntu/hrb-platform/server/_core/index.ts' },
  { id: '3', type: 'PROCESS', name: 'execve', pid: 5678, comm: 'pnpm', timestamp: '2026-08-02T07:14:50Z', suspicious: false, details: 'pnpm build' },
  { id: '4', type: 'FILE', name: 'write', pid: 1234, comm: 'node', timestamp: '2026-08-02T07:14:45Z', suspicious: false, details: '/tmp/hrb.log' },
  { id: '5', type: 'NETWORK', name: 'tcp_connect', pid: 9999, comm: 'unknown', timestamp: '2026-08-02T07:14:40Z', suspicious: true, details: '0.0.0.0:4444 (suspicious port)' },
]

const TYPE_STYLE: Record<string, string> = {
  SYSCALL: 'bg-blue-500/20 text-blue-400',
  NETWORK: 'bg-green-500/20 text-green-400',
  FILE: 'bg-orange-500/20 text-orange-400',
  PROCESS: 'bg-purple-500/20 text-purple-400',
}

export default function eBPFPage() {
  const navigate = useNavigate()
  const [events, setEvents] = useState<eBPFEvent[]>(MOCK_EVENTS)
  const [live, setLive] = useState(false)
  const [filter, setFilter] = useState<string>('ALL')

  useEffect(() => {
    if (!live) return
    const interval = setInterval(() => {
      const types: eBPFEvent['type'][] = ['SYSCALL', 'NETWORK', 'FILE', 'PROCESS']
      const newEvent: eBPFEvent = {
        id: Date.now().toString(),
        type: types[Math.floor(Math.random() * types.length)],
        name: ['read', 'write', 'tcp_connect', 'execve'][Math.floor(Math.random() * 4)],
        pid: Math.floor(Math.random() * 9000) + 1000,
        comm: ['node', 'pnpm', 'tsx', 'mysql'][Math.floor(Math.random() * 4)],
        timestamp: new Date().toISOString(),
        suspicious: Math.random() < 0.05,
        details: 'live event',
      }
      setEvents(prev => [newEvent, ...prev.slice(0, 19)])
    }, 1500)
    return () => clearInterval(interval)
  }, [live])

  const filtered = filter === 'ALL' ? events : filter === 'SUSPICIOUS' ? events.filter(e => e.suspicious) : events.filter(e => e.type === filter)

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 flex items-center justify-center"><Eye className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">مراقبة eBPF</h1>
          <p className="text-xs text-gray-400">eBPF Observability — Syscalls + Network | BND-42</p>
        </div>
      </div>

      {/* Live Toggle */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div className="flex gap-2 flex-wrap">
          {['ALL', 'SUSPICIOUS', 'SYSCALL', 'NETWORK', 'FILE', 'PROCESS'].map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded-lg text-xs transition-colors ${filter === f ? 'bg-teal-600 text-white' : 'bg-white/10 text-gray-400 hover:bg-white/15'}`}>
              {f === 'ALL' ? 'الكل' : f === 'SUSPICIOUS' ? '⚠ مشبوه' : f}
            </button>
          ))}
        </div>
        <button onClick={() => setLive(!live)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${live ? 'bg-red-600 text-white' : 'bg-teal-600 text-white'}`}>
          <Activity className={`w-3 h-3 ${live ? 'animate-pulse' : ''}`} />
          {live ? 'إيقاف البث' : 'بث مباشر'}
        </button>
      </div>

      {/* Events */}
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {filtered.map(event => (
          <div key={event.id} className={`rounded-lg border p-3 text-xs font-mono ${event.suspicious ? 'border-red-500/30 bg-red-500/5' : 'border-white/10 bg-white/5'}`}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-1.5 py-0.5 rounded ${TYPE_STYLE[event.type]}`}>{event.type}</span>
              <span className="text-white font-semibold">{event.name}</span>
              <span className="text-gray-500">pid={event.pid}</span>
              <span className="text-gray-400">comm={event.comm}</span>
              {event.suspicious && <span className="text-red-400">⚠ مشبوه</span>}
              <span className="text-gray-600 mr-auto">{new Date(event.timestamp).toLocaleTimeString('ar-SA')}</span>
            </div>
            <div className="text-gray-500 mt-1 truncate">{event.details}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-042 | eBPF — UI Simulator (kernel eBPF programs pending) | ITEM_42_STATUS=LIMITED
        <br />ملاحظة: التنفيذ الكامل يتطلب Linux kernel 5.8+ وroot access وCLAUDE_TASK_5.
      </div>
    </div>
  )
}
