/**
 * BND-41 — Chaos Engineering
 * حقن الأخطاء وقياس المرونة
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Zap, ChevronLeft, Play, Square, RefreshCw, AlertTriangle, CheckCircle2, Activity, Shield } from 'lucide-react'

interface ChaosExperiment {
  id: string
  name: string
  nameAr: string
  type: 'LATENCY' | 'ERROR' | 'KILL' | 'RESOURCE'
  target: string
  hypothesis: string
  status: 'IDLE' | 'RUNNING' | 'PASSED' | 'FAILED'
  result?: string
  severity: 'LOW' | 'MEDIUM' | 'HIGH'
}

const EXPERIMENTS: ChaosExperiment[] = [
  { id: 'ch-01', name: 'LatencyInjection', nameAr: 'حقن تأخير', type: 'LATENCY', target: 'logistics-api', hypothesis: 'النظام يستجيب بـ fallback خلال 5 ثوانٍ', status: 'IDLE', severity: 'LOW' },
  { id: 'ch-02', name: 'ErrorInjection', nameAr: 'حقن خطأ 500', type: 'ERROR', target: 'accounting-api', hypothesis: 'Circuit breaker يفتح بعد 3 أخطاء متتالية', status: 'IDLE', severity: 'MEDIUM' },
  { id: 'ch-03', name: 'ResourceExhaustion', nameAr: 'استنزاف الموارد', type: 'RESOURCE', target: 'db-pool', hypothesis: 'Connection pool يُعيد المحاولة تلقائياً', status: 'IDLE', severity: 'HIGH' },
  { id: 'ch-04', name: 'ServiceKill', nameAr: 'إيقاف خدمة', type: 'KILL', target: 'notification-service', hypothesis: 'الشحنات تُكمَل بدون إشعارات', status: 'IDLE', severity: 'MEDIUM' },
]

const TYPE_STYLE: Record<string, string> = {
  LATENCY: 'bg-yellow-500/20 text-yellow-400',
  ERROR: 'bg-red-500/20 text-red-400',
  KILL: 'bg-red-700/20 text-red-500',
  RESOURCE: 'bg-orange-500/20 text-orange-400',
}
const SEV_STYLE: Record<string, string> = {
  LOW: 'bg-green-500/20 text-green-400',
  MEDIUM: 'bg-yellow-500/20 text-yellow-400',
  HIGH: 'bg-red-500/20 text-red-400',
}

export default function ChaosPage() {
  const navigate = useNavigate()
  const [experiments, setExperiments] = useState<ChaosExperiment[]>(EXPERIMENTS)
  const [safeMode, setSafeMode] = useState(true)

  const runExperiment = (id: string) => {
    if (safeMode && experiments.find(e => e.id === id)?.severity === 'HIGH') {
      alert('الوضع الآمن مفعّل. أوقف الوضع الآمن لتشغيل التجارب عالية الخطورة.')
      return
    }
    setExperiments(prev => prev.map(e => e.id === id ? { ...e, status: 'RUNNING' } : e))
    setTimeout(() => {
      const passed = Math.random() > 0.2
      setExperiments(prev => prev.map(e => e.id === id ? {
        ...e, status: passed ? 'PASSED' : 'FAILED',
        result: passed ? 'النظام صمد — الفرضية مؤكدة' : 'الفرضية مرفوضة — يحتاج إصلاح',
      } : e))
    }, 2000)
  }

  const reset = () => setExperiments(EXPERIMENTS.map(e => ({ ...e, status: 'IDLE', result: undefined })))

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-yellow-500 to-orange-600 flex items-center justify-center"><Zap className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">هندسة الفوضى</h1>
          <p className="text-xs text-gray-400">Chaos Engineering — Fault Injection | BND-41</p>
        </div>
      </div>

      {/* Safe Mode Toggle */}
      <div className="mb-6 p-4 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-white text-sm">الوضع الآمن</h3>
          <p className="text-xs text-gray-400">يمنع تشغيل التجارب عالية الخطورة</p>
        </div>
        <button onClick={() => setSafeMode(!safeMode)}
          className={`relative w-12 h-6 rounded-full transition-colors ${safeMode ? 'bg-green-500' : 'bg-red-500'}`}>
          <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${safeMode ? 'right-1' : 'left-1'}`} />
        </button>
      </div>

      {!safeMode && (
        <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
          <p className="text-xs text-red-300">تحذير: الوضع الآمن معطّل. التجارب عالية الخطورة قد تؤثر على الإنتاج.</p>
        </div>
      )}

      <div className="flex justify-between items-center mb-4">
        <div className="flex gap-3">
          <div className="bg-green-500/10 rounded-xl px-3 py-1.5 border border-green-500/20 text-center"><div className="text-sm font-bold text-green-400">{experiments.filter(e => e.status === 'PASSED').length}</div><div className="text-xs text-gray-400">نجح</div></div>
          <div className="bg-red-500/10 rounded-xl px-3 py-1.5 border border-red-500/20 text-center"><div className="text-sm font-bold text-red-400">{experiments.filter(e => e.status === 'FAILED').length}</div><div className="text-xs text-gray-400">فشل</div></div>
        </div>
        <button onClick={reset} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-gray-300 text-xs transition-colors"><RefreshCw className="w-3 h-3" />إعادة تعيين</button>
      </div>

      <div className="space-y-3">
        {experiments.map(exp => (
          <div key={exp.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-medium text-white text-sm">{exp.nameAr}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${TYPE_STYLE[exp.type]}`}>{exp.type}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${SEV_STYLE[exp.severity]}`}>{exp.severity}</span>
                </div>
                <p className="text-xs text-gray-400 mb-1">الهدف: <span className="font-mono text-gray-300">{exp.target}</span></p>
                <p className="text-xs text-gray-500">الفرضية: {exp.hypothesis}</p>
                {exp.result && (
                  <div className={`mt-2 p-2 rounded-lg text-xs ${exp.status === 'PASSED' ? 'bg-green-500/10 text-green-300' : 'bg-red-500/10 text-red-300'}`}>
                    {exp.result}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 mr-3">
                {exp.status === 'RUNNING' && <RefreshCw className="w-4 h-4 text-yellow-400 animate-spin" />}
                {exp.status === 'PASSED' && <CheckCircle2 className="w-5 h-5 text-green-400" />}
                {exp.status === 'FAILED' && <AlertTriangle className="w-5 h-5 text-red-400" />}
                {exp.status === 'IDLE' && (
                  <button onClick={() => runExperiment(exp.id)}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-colors ${exp.severity === 'HIGH' && safeMode ? 'bg-gray-600/20 text-gray-500 cursor-not-allowed' : 'bg-yellow-600/20 hover:bg-yellow-600/30 text-yellow-400'}`}>
                    <Zap className="w-3 h-3" />تشغيل
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-041 | Chaos Engineering — UI Simulator (Gremlin/Chaos Monkey integration pending) | ITEM_41_STATUS=LIMITED
      </div>
    </div>
  )
}

