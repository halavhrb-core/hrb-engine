/**
 * BND-38 — DST Simulator (Deterministic Simulation Testing)
 * محاكاة الأخطاء والحالات الحدية في بيئة آمنة
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FlaskConical, ChevronLeft, Play, Square, RefreshCw, CheckCircle2, XCircle, Clock, AlertTriangle } from 'lucide-react'

interface Scenario {
  id: string
  name: string
  nameAr: string
  description: string
  category: 'NETWORK' | 'DB' | 'AUTH' | 'TENANT' | 'PAYMENT'
  expectedResult: string
  status: 'IDLE' | 'RUNNING' | 'PASSED' | 'FAILED'
  duration?: number
  seed?: number
}

const SCENARIOS: Scenario[] = [
  { id: 'net-partition', name: 'NetworkPartition', nameAr: 'انقطاع الشبكة', description: 'محاكاة انقطاع كامل للشبكة بين الخدمات', category: 'NETWORK', expectedResult: 'DLQ يستقبل الرسائل الفاشلة', status: 'IDLE', seed: 42 },
  { id: 'db-timeout', name: 'DBTimeout', nameAr: 'انتهاء مهلة DB', description: 'محاكاة تأخر قاعدة البيانات > 30 ثانية', category: 'DB', expectedResult: 'Circuit breaker يفتح بعد 3 محاولات', status: 'IDLE', seed: 137 },
  { id: 'tenant-leak', name: 'TenantLeak', nameAr: 'تسريب بيانات المستأجر', description: 'محاولة الوصول لبيانات مستأجر آخر', category: 'TENANT', expectedResult: '403 Forbidden + audit log', status: 'IDLE', seed: 99 },
  { id: 'token-expire', name: 'TokenExpiry', nameAr: 'انتهاء صلاحية Token', description: 'محاكاة انتهاء JWT أثناء عملية حرجة', category: 'AUTH', expectedResult: 'إعادة التوجيه لتسجيل الدخول', status: 'IDLE', seed: 256 },
  { id: 'payment-double', name: 'DoubleCharge', nameAr: 'شحن مزدوج', description: 'محاكاة إرسال طلب الدفع مرتين', category: 'PAYMENT', expectedResult: 'Idempotency key يمنع الشحن المزدوج', status: 'IDLE', seed: 512 },
  { id: 'cascade-fail', name: 'CascadeFailure', nameAr: 'فشل متسلسل', description: 'فشل خدمة واحدة يُسقط الخدمات المعتمدة', category: 'NETWORK', expectedResult: 'Bulkhead يعزل الفشل', status: 'IDLE', seed: 1024 },
]

const CAT_STYLE: Record<string, string> = {
  NETWORK: 'bg-blue-500/20 text-blue-400',
  DB: 'bg-orange-500/20 text-orange-400',
  AUTH: 'bg-purple-500/20 text-purple-400',
  TENANT: 'bg-red-500/20 text-red-400',
  PAYMENT: 'bg-green-500/20 text-green-400',
}

export default function DSTPage() {
  const navigate = useNavigate()
  const [scenarios, setScenarios] = useState<Scenario[]>(SCENARIOS)
  const [runningAll, setRunningAll] = useState(false)

  const runScenario = (id: string) => {
    setScenarios(prev => prev.map(s => s.id === id ? { ...s, status: 'RUNNING' } : s))
    const delay = 1000 + Math.random() * 2000
    setTimeout(() => {
      const passed = Math.random() > 0.15
      setScenarios(prev => prev.map(s => s.id === id ? { ...s, status: passed ? 'PASSED' : 'FAILED', duration: Math.round(delay) } : s))
    }, delay)
  }

  const runAll = () => {
    setRunningAll(true)
    scenarios.forEach((s, i) => setTimeout(() => runScenario(s.id), i * 800))
    setTimeout(() => setRunningAll(false), scenarios.length * 800 + 3000)
  }

  const reset = () => setScenarios(SCENARIOS.map(s => ({ ...s, status: 'IDLE', duration: undefined })))

  const passed = scenarios.filter(s => s.status === 'PASSED').length
  const failed = scenarios.filter(s => s.status === 'FAILED').length

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-700 flex items-center justify-center"><FlaskConical className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">محاكي DST</h1>
          <p className="text-xs text-gray-400">Deterministic Simulation Testing | BND-38</p>
        </div>
      </div>

      {/* Stats + Controls */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div className="flex gap-3">
          <div className="bg-green-500/10 rounded-xl px-4 py-2 border border-green-500/20 text-center">
            <div className="text-lg font-bold text-green-400">{passed}</div>
            <div className="text-xs text-gray-400">نجح</div>
          </div>
          <div className="bg-red-500/10 rounded-xl px-4 py-2 border border-red-500/20 text-center">
            <div className="text-lg font-bold text-red-400">{failed}</div>
            <div className="text-xs text-gray-400">فشل</div>
          </div>
          <div className="bg-white/5 rounded-xl px-4 py-2 border border-white/10 text-center">
            <div className="text-lg font-bold text-white">{scenarios.length}</div>
            <div className="text-xs text-gray-400">إجمالي</div>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={reset} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-gray-300 text-xs transition-colors">
            <RefreshCw className="w-3 h-3" />إعادة تعيين
          </button>
          <button onClick={runAll} disabled={runningAll} className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium transition-colors disabled:opacity-50">
            <Play className="w-3 h-3" />تشغيل الكل
          </button>
        </div>
      </div>

      {/* Scenarios */}
      <div className="space-y-3">
        {scenarios.map(scenario => (
          <div key={scenario.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-medium text-white text-sm">{scenario.nameAr}</span>
                  <span className="text-xs text-gray-500 font-mono">{scenario.name}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${CAT_STYLE[scenario.category]}`}>{scenario.category}</span>
                  {scenario.seed && <span className="text-xs text-gray-600 font-mono">seed={scenario.seed}</span>}
                </div>
                <p className="text-xs text-gray-400 mb-1">{scenario.description}</p>
                <p className="text-xs text-gray-500">النتيجة المتوقعة: <span className="text-gray-300">{scenario.expectedResult}</span></p>
                {scenario.duration && <p className="text-xs text-gray-600 mt-1">المدة: {scenario.duration}ms</p>}
              </div>
              <div className="flex items-center gap-2 mr-3">
                {scenario.status === 'RUNNING' && <RefreshCw className="w-4 h-4 text-cyan-400 animate-spin" />}
                {scenario.status === 'PASSED' && <CheckCircle2 className="w-5 h-5 text-green-400" />}
                {scenario.status === 'FAILED' && <XCircle className="w-5 h-5 text-red-400" />}
                {scenario.status === 'IDLE' && (
                  <button onClick={() => runScenario(scenario.id)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-400 text-xs transition-colors">
                    <Play className="w-3 h-3" />تشغيل
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-038 | DST Simulator — محاكاة في المتصفح (UI only) | ITEM_38_STATUS=LIMITED
        <br />ملاحظة: التنفيذ الكامل (FoundationDB-style DST) يتطلب CLAUDE_TASK_5.
      </div>
    </div>
  )
}
