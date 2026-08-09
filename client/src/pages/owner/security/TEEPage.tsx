/**
 * BND-43 — TEE (Trusted Execution Environment)
 * إدارة الحوسبة السرية والمناطق الآمنة
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, ChevronLeft, Shield, CheckCircle2, AlertTriangle, Cpu, Key, Info } from 'lucide-react'

interface TEEEnclave {
  id: string
  name: string
  nameAr: string
  type: 'SGX' | 'TrustZone' | 'SEV' | 'Simulated'
  status: 'RUNNING' | 'STOPPED' | 'ATTESTED' | 'PENDING'
  purpose: string
  memoryMB: number
  lastAttestation: string
  pcrValues?: string[]
}

const ENCLAVES: TEEEnclave[] = [
  { id: 'enc-01', name: 'KeyVault', nameAr: 'خزنة المفاتيح', type: 'Simulated', status: 'RUNNING', purpose: 'تخزين مفاتيح التشفير AES-256', memoryMB: 64, lastAttestation: '2026-08-02T07:00:00Z', pcrValues: ['0x00', '0x01', '0x02'] },
  { id: 'enc-02', name: 'PIIProcessor', nameAr: 'معالج البيانات الشخصية', type: 'Simulated', status: 'ATTESTED', purpose: 'معالجة البيانات الشخصية بدون تسريب', memoryMB: 128, lastAttestation: '2026-08-02T06:00:00Z' },
  { id: 'enc-03', name: 'PaymentProcessor', nameAr: 'معالج المدفوعات', type: 'Simulated', status: 'PENDING', purpose: 'معالجة بيانات البطاقات الائتمانية', memoryMB: 256, lastAttestation: 'مخطط' },
]

const STATUS_STYLE: Record<string, string> = {
  RUNNING: 'bg-green-500/20 text-green-400',
  STOPPED: 'bg-gray-500/20 text-gray-400',
  ATTESTED: 'bg-blue-500/20 text-blue-400',
  PENDING: 'bg-yellow-500/20 text-yellow-400',
}
const STATUS_LABEL: Record<string, string> = {
  RUNNING: 'يعمل',
  STOPPED: 'متوقف',
  ATTESTED: 'مُصادَق',
  PENDING: 'مخطط',
}

export default function TEEPage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-500 to-slate-700 flex items-center justify-center"><Lock className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">بيئة التنفيذ الموثوقة</h1>
          <p className="text-xs text-gray-400">TEE — Trusted Execution Environment | BND-43</p>
        </div>
      </div>

      <div className="mb-4 p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-start gap-2">
        <Info className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
        <p className="text-xs text-blue-300">
          TEE يضمن أن الكود يعمل في منطقة معزولة لا يستطيع المشرف نفسه الاطلاع على محتواها.
          الحالة الحالية: محاكاة (Simulated) — Intel SGX يتطلب CLAUDE_TASK_5.
        </p>
      </div>

      <div className="space-y-4">
        {ENCLAVES.map(enclave => (
          <div key={enclave.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-start justify-between mb-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <Cpu className="w-4 h-4 text-slate-400" />
                  <span className="font-medium text-white">{enclave.nameAr}</span>
                  <span className="text-xs text-gray-500 font-mono">{enclave.name}</span>
                  <span className="text-xs px-1.5 py-0.5 rounded bg-white/10 text-gray-400">{enclave.type}</span>
                </div>
                <p className="text-xs text-gray-400">{enclave.purpose}</p>
              </div>
              <span className={`text-xs px-2 py-1 rounded-full ${STATUS_STYLE[enclave.status]}`}>{STATUS_LABEL[enclave.status]}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs text-gray-400">
              <div><span className="text-gray-500">الذاكرة: </span>{enclave.memoryMB} MB</div>
              <div><span className="text-gray-500">آخر مصادقة: </span>{enclave.lastAttestation !== 'مخطط' ? new Date(enclave.lastAttestation).toLocaleString('ar-SA') : 'مخطط'}</div>
            </div>

            {enclave.pcrValues && (
              <div className="mt-2 p-2 rounded-lg bg-black/30 border border-white/5">
                <p className="text-xs text-gray-500 mb-1">PCR Values:</p>
                <div className="flex gap-2 flex-wrap">
                  {enclave.pcrValues.map((pcr, i) => (
                    <span key={i} className="text-xs font-mono text-green-300">{pcr}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-043 | TEE — Simulated (Intel SGX / AMD SEV pending) | ITEM_43_STATUS=LIMITED
      </div>
    </div>
  )
}
