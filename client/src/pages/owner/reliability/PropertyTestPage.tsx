/**
 * BND-40 — Property-Based Testing
 * اختبار الخصائص مع fast-check
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { TestTube2, ChevronLeft, Play, RefreshCw, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react'

interface PropertyTest {
  id: string
  name: string
  nameAr: string
  property: string
  runs: number
  shrinks: number
  status: 'IDLE' | 'RUNNING' | 'PASSED' | 'FAILED'
  counterexample?: string
  module: string
}

const PROPERTY_TESTS: PropertyTest[] = [
  { id: 'pt-01', name: 'tenantIsolation', nameAr: 'عزل المستأجر', property: 'لكل طلب عشوائي: tenant_id في الاستجابة = tenant_id في الطلب', runs: 1000, shrinks: 0, status: 'IDLE', module: 'identity' },
  { id: 'pt-02', name: 'shipmentStatusTransition', nameAr: 'انتقال حالة الشحنة', property: 'الحالات المسموح بها فقط: PENDING→IN_TRANSIT→DELIVERED', runs: 500, shrinks: 0, status: 'IDLE', module: 'logistics' },
  { id: 'pt-03', name: 'idempotentPayment', nameAr: 'دفعة idempotent', property: 'إرسال نفس الدفعة N مرة = إرسالها مرة واحدة', runs: 200, shrinks: 0, status: 'IDLE', module: 'accounting' },
  { id: 'pt-04', name: 'rbacMonotone', nameAr: 'RBAC رتيب', property: 'إضافة دور لا تُقلل الصلاحيات الموجودة', runs: 300, shrinks: 0, status: 'IDLE', module: 'identity' },
  { id: 'pt-05', name: 'auditLogCompleteness', nameAr: 'اكتمال سجل التدقيق', property: 'كل عملية لها سجل في audit_log', runs: 100, shrinks: 0, status: 'IDLE', module: 'audit' },
]

export default function PropertyTestPage() {
  const navigate = useNavigate()
  const [tests, setTests] = useState<PropertyTest[]>(PROPERTY_TESTS)
  const [runningAll, setRunningAll] = useState(false)

  const runTest = (id: string) => {
    setTests(prev => prev.map(t => t.id === id ? { ...t, status: 'RUNNING' } : t))
    const delay = 800 + Math.random() * 1500
    setTimeout(() => {
      const passed = Math.random() > 0.1
      setTests(prev => prev.map(t => t.id === id ? {
        ...t, status: passed ? 'PASSED' : 'FAILED',
        counterexample: passed ? undefined : `{ tenant_id: "other", data: {...} }`,
        shrinks: passed ? 0 : Math.floor(Math.random() * 5),
      } : t))
    }, delay)
  }

  const runAll = () => {
    setRunningAll(true)
    tests.forEach((t, i) => setTimeout(() => runTest(t.id), i * 600))
    setTimeout(() => setRunningAll(false), tests.length * 600 + 2500)
  }

  const reset = () => setTests(PROPERTY_TESTS)
  const passed = tests.filter(t => t.status === 'PASSED').length
  const failed = tests.filter(t => t.status === 'FAILED').length

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-pink-500 to-pink-700 flex items-center justify-center"><TestTube2 className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">اختبار الخصائص</h1>
          <p className="text-xs text-gray-400">Property-Based Testing — fast-check | BND-40</p>
        </div>
      </div>

      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div className="flex gap-3">
          <div className="bg-green-500/10 rounded-xl px-4 py-2 border border-green-500/20 text-center"><div className="text-lg font-bold text-green-400">{passed}</div><div className="text-xs text-gray-400">نجح</div></div>
          <div className="bg-red-500/10 rounded-xl px-4 py-2 border border-red-500/20 text-center"><div className="text-lg font-bold text-red-400">{failed}</div><div className="text-xs text-gray-400">فشل</div></div>
          <div className="bg-white/5 rounded-xl px-4 py-2 border border-white/10 text-center"><div className="text-lg font-bold text-white">{tests.length}</div><div className="text-xs text-gray-400">إجمالي</div></div>
        </div>
        <div className="flex gap-2">
          <button onClick={reset} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-gray-300 text-xs transition-colors"><RefreshCw className="w-3 h-3" />إعادة تعيين</button>
          <button onClick={runAll} disabled={runningAll} className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-xs font-medium transition-colors disabled:opacity-50"><Play className="w-3 h-3" />تشغيل الكل</button>
        </div>
      </div>

      <div className="space-y-3">
        {tests.map(test => (
          <div key={test.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-medium text-white text-sm">{test.nameAr}</span>
                  <span className="text-xs text-gray-500 font-mono">{test.name}</span>
                  <span className="text-xs px-1.5 py-0.5 rounded bg-white/10 text-gray-400">{test.module}</span>
                  <span className="text-xs text-gray-600">{test.runs.toLocaleString()} تشغيل</span>
                </div>
                <p className="text-xs text-gray-400 mb-1">{test.property}</p>
                {test.status === 'FAILED' && test.counterexample && (
                  <div className="mt-2 p-2 rounded-lg bg-red-500/10 border border-red-500/20">
                    <p className="text-xs text-red-300">مثال مضاد: <code className="font-mono">{test.counterexample}</code></p>
                    <p className="text-xs text-red-400">Shrinks: {test.shrinks}</p>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 mr-3">
                {test.status === 'RUNNING' && <RefreshCw className="w-4 h-4 text-pink-400 animate-spin" />}
                {test.status === 'PASSED' && <CheckCircle2 className="w-5 h-5 text-green-400" />}
                {test.status === 'FAILED' && <XCircle className="w-5 h-5 text-red-400" />}
                {test.status === 'IDLE' && (
                  <button onClick={() => runTest(test.id)} className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-600/20 hover:bg-pink-600/30 text-pink-400 text-xs transition-colors"><Play className="w-3 h-3" />تشغيل</button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-040 | Property Testing — UI Simulator (fast-check integration pending) | ITEM_40_STATUS=LIMITED
      </div>
    </div>
  )
}
