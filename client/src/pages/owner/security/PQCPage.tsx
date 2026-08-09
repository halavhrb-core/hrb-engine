/**
 * BND-45 — Post-Quantum Cryptography UI
 * إدارة مفاتيح ما بعد الكم
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Atom, ChevronLeft, Key, RefreshCw, CheckCircle2, AlertTriangle, Info, Shield, Lock } from 'lucide-react'

interface PQCKey {
  id: string
  algorithm: string
  purpose: string
  purposeAr: string
  keySize: string
  status: 'ACTIVE' | 'ROTATING' | 'DEPRECATED' | 'PLANNED'
  createdAt: string
  expiresAt: string
  quantumSafe: boolean
  nistLevel: number
}

const PQC_KEYS: PQCKey[] = [
  { id: 'pqc-01', algorithm: 'CRYSTALS-Kyber-768', purpose: 'Key Encapsulation', purposeAr: 'تغليف المفاتيح', keySize: '1184 bytes', status: 'PLANNED', createdAt: 'مخطط', expiresAt: 'مخطط', quantumSafe: true, nistLevel: 3 },
  { id: 'pqc-02', algorithm: 'CRYSTALS-Dilithium3', purpose: 'Digital Signature', purposeAr: 'التوقيع الرقمي', keySize: '2420 bytes', status: 'PLANNED', createdAt: 'مخطط', expiresAt: 'مخطط', quantumSafe: true, nistLevel: 3 },
  { id: 'pqc-03', algorithm: 'AES-256-GCM', purpose: 'Symmetric Encryption', purposeAr: 'التشفير المتماثل', keySize: '256 bits', status: 'ACTIVE', createdAt: '2026-07-29', expiresAt: '2027-07-29', quantumSafe: false, nistLevel: 0 },
  { id: 'pqc-04', algorithm: 'RSA-4096', purpose: 'JWT Signing', purposeAr: 'توقيع JWT', keySize: '4096 bits', status: 'ACTIVE', createdAt: '2026-07-29', expiresAt: '2027-07-29', quantumSafe: false, nistLevel: 0 },
]

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'bg-green-500/20 text-green-400',
  ROTATING: 'bg-blue-500/20 text-blue-400',
  DEPRECATED: 'bg-gray-500/20 text-gray-400',
  PLANNED: 'bg-yellow-500/20 text-yellow-400',
}
const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'نشط',
  ROTATING: 'جاري التدوير',
  DEPRECATED: 'مهجور',
  PLANNED: 'مخطط',
}

export default function PQCPage() {
  const navigate = useNavigate()
  const [migrationStatus] = useState({ progress: 0, total: 4, pqcReady: 0 })

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-700 flex items-center justify-center"><Atom className="w-5 h-5 text-white" /></div>
        <div>
          <h1 className="text-xl font-bold text-white">تشفير ما بعد الكم</h1>
          <p className="text-xs text-gray-400">Post-Quantum Cryptography — NIST PQC | BND-45</p>
        </div>
      </div>

      {/* Migration Progress */}
      <div className="mb-6 p-4 rounded-2xl border border-white/10 bg-white/5">
        <h3 className="font-semibold text-white text-sm mb-2">تقدم الهجرة إلى PQC</h3>
        <div className="flex items-center gap-3 mb-2">
          <div className="flex-1 bg-white/10 rounded-full h-2">
            <div className="bg-violet-500 h-2 rounded-full" style={{ width: `${(migrationStatus.pqcReady / migrationStatus.total) * 100}%` }} />
          </div>
          <span className="text-xs text-gray-400">{migrationStatus.pqcReady}/{migrationStatus.total}</span>
        </div>
        <p className="text-xs text-gray-500">
          {migrationStatus.pqcReady === 0 ? 'لم تبدأ الهجرة بعد — تتطلب CLAUDE_TASK_5' : `${migrationStatus.pqcReady} مفتاح جاهز للكم`}
        </p>
      </div>

      {/* PQC Info */}
      <div className="mb-4 p-3 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-start gap-2">
        <Info className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
        <p className="text-xs text-violet-300">
          CRYSTALS-Kyber وDilithium هي خوارزميات NIST المعتمدة لما بعد الكم (2024).
          الكمبيوتر الكمي يكسر RSA وECC — PQC يضمن أمان البيانات للعقود القادمة.
        </p>
      </div>

      {/* Keys */}
      <div className="space-y-3">
        {PQC_KEYS.map(key => (
          <div key={key.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-start justify-between mb-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <Key className="w-4 h-4 text-gray-400" />
                  <span className="font-medium text-white text-sm">{key.purposeAr}</span>
                  {key.quantumSafe && <span className="text-xs px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-400">⚛ Quantum-Safe</span>}
                  {!key.quantumSafe && <span className="text-xs px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-400">⚠ كلاسيكي</span>}
                </div>
                <div className="text-xs font-mono text-gray-400">{key.algorithm}</div>
              </div>
              <span className={`text-xs px-2 py-1 rounded-full ${STATUS_STYLE[key.status]}`}>{STATUS_LABEL[key.status]}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-gray-500 mt-2">
              <div>الحجم: <span className="text-gray-300">{key.keySize}</span></div>
              {key.nistLevel > 0 && <div>NIST Level: <span className="text-violet-300">{key.nistLevel}</span></div>}
              <div>إنشاء: <span className="text-gray-300">{key.createdAt}</span></div>
              <div>انتهاء: <span className="text-gray-300">{key.expiresAt}</span></div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-045 | PQC — UI Planning (liboqs integration pending) | ITEM_45_STATUS=LIMITED
        <br />ملاحظة: التنفيذ الكامل يتطلب liboqs + CLAUDE_TASK_5.
      </div>
    </div>
  )
}

