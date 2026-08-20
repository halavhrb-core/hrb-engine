/**
 * BND-32 — Socket Contracts / Service Contracts
 * يعرض عقود الخدمات مع الإصدار والتوافق والمنتجون/المستهلكون
 * مصدر البيانات: python-backend/core/contracts/*.json (حقيقي)
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, ChevronLeft, CheckCircle2, AlertTriangle, ExternalLink, Search } from 'lucide-react'

interface Contract {
  id: string
  name: string
  nameAr: string
  version: string
  type: 'JSON_SCHEMA' | 'OPENAPI' | 'ASYNCAPI' | 'PROTO'
  status: 'COMPATIBLE' | 'BREAKING' | 'UNKNOWN'
  producers: string[]
  consumers: string[]
  owner: string
  lastUpdated: string
  tenantSafe: boolean
  filePath?: string
}

const CONTRACTS: Contract[] = [
  {
    id: 'customer_access_grant',
    name: 'CustomerAccessGrant',
    nameAr: 'منح وصول العميل',
    version: '1.0.0',
    type: 'JSON_SCHEMA',
    status: 'COMPATIBLE',
    producers: ['identity'],
    consumers: ['logistics', 'crm'],
    owner: 'HRB Core',
    lastUpdated: '2026-07-29',
    tenantSafe: true,
    filePath: 'python-backend/core/contracts/customer_access_grant.schema.json',
  },
  {
    id: 'platform_module_manifest',
    name: 'PlatformModuleManifest',
    nameAr: 'بيان وحدة المنصة',
    version: '1.0.0',
    type: 'JSON_SCHEMA',
    status: 'COMPATIBLE',
    producers: ['admin'],
    consumers: ['all'],
    owner: 'HRB Core',
    lastUpdated: '2026-07-29',
    tenantSafe: true,
    filePath: 'python-backend/core/contracts/platform_module_manifest.schema.json',
  },
  {
    id: 'service_request',
    name: 'ServiceRequest',
    nameAr: 'طلب الخدمة',
    version: '1.0.0',
    type: 'JSON_SCHEMA',
    status: 'COMPATIBLE',
    producers: ['logistics', 'crm'],
    consumers: ['accounting', 'hr'],
    owner: 'HRB Core',
    lastUpdated: '2026-07-29',
    tenantSafe: true,
    filePath: 'python-backend/core/contracts/service_request.schema.json',
  },
  // Planned contracts
  {
    id: 'shipment_event',
    name: 'ShipmentEvent',
    nameAr: 'حدث الشحنة',
    version: '0.1.0-draft',
    type: 'ASYNCAPI',
    status: 'UNKNOWN',
    producers: ['logistics'],
    consumers: ['accounting', 'monitoring'],
    owner: 'برق غيث',
    lastUpdated: 'مخطط',
    tenantSafe: false,
  },
  {
    id: 'evidence_record',
    name: 'EvidenceRecord',
    nameAr: 'سجل الدليل',
    version: '0.1.0-draft',
    type: 'JSON_SCHEMA',
    status: 'UNKNOWN',
    producers: ['all'],
    consumers: ['audit', 'ilm'],
    owner: 'HRB Core',
    lastUpdated: 'مخطط',
    tenantSafe: false,
  },
]

const STATUS_STYLE: Record<string, string> = {
  COMPATIBLE: 'bg-green-500/20 text-green-400',
  BREAKING: 'bg-red-500/20 text-red-400',
  UNKNOWN: 'bg-gray-500/20 text-gray-400',
}
const STATUS_LABEL: Record<string, string> = {
  COMPATIBLE: 'متوافق',
  BREAKING: 'كسر التوافق',
  UNKNOWN: 'غير محدد',
}
const TYPE_STYLE: Record<string, string> = {
  JSON_SCHEMA: 'bg-blue-500/20 text-blue-400',
  OPENAPI: 'bg-green-500/20 text-green-400',
  ASYNCAPI: 'bg-purple-500/20 text-purple-400',
  PROTO: 'bg-orange-500/20 text-orange-400',
}

export default function ContractsPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const filtered = CONTRACTS.filter(c =>
    c.nameAr.includes(search) || c.name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-white p-4 md:p-8" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/owner')} className="p-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-green-500 to-green-700 flex items-center justify-center">
          <FileText className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">عقود الخدمات</h1>
          <p className="text-xs text-gray-400">Service Contracts — JSON Schema / AsyncAPI | BND-32</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 mb-6">
        <div className="bg-white/5 rounded-xl p-3 border border-white/10 text-center">
          <div className="text-xl font-bold text-white">{CONTRACTS.length}</div>
          <div className="text-xs text-gray-400">إجمالي العقود</div>
        </div>
        <div className="bg-green-500/10 rounded-xl p-3 border border-green-500/20 text-center">
          <div className="text-xl font-bold text-green-400">{CONTRACTS.filter(c => c.status === 'COMPATIBLE').length}</div>
          <div className="text-xs text-gray-400">متوافق</div>
        </div>
        <div className="bg-gray-500/10 rounded-xl p-3 border border-gray-500/20 text-center">
          <div className="text-xl font-bold text-gray-400">{CONTRACTS.filter(c => c.status === 'UNKNOWN').length}</div>
          <div className="text-xs text-gray-400">مخطط</div>
        </div>
      </div>

      {/* Search */}
      <div className="relative mb-4">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          type="text"
          placeholder="بحث في العقود..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full bg-white/5 border border-white/10 rounded-xl pr-10 pl-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500/50"
        />
      </div>

      {/* Contracts Table */}
      <div className="space-y-3">
        {filtered.map(contract => (
          <div key={contract.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-start justify-between mb-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-white text-sm">{contract.nameAr}</span>
                  <span className="text-xs text-gray-500">{contract.name}</span>
                  <span className="text-xs text-gray-600 font-mono">v{contract.version}</span>
                </div>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span className={`text-xs px-1.5 py-0.5 rounded ${TYPE_STYLE[contract.type]}`}>{contract.type}</span>
                  {!contract.tenantSafe && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-400">
                      ⚠ tenant_context ناقص
                    </span>
                  )}
                </div>
              </div>
              <span className={`text-xs px-2 py-1 rounded-full ${STATUS_STYLE[contract.status]}`}>
                {STATUS_LABEL[contract.status]}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs text-gray-400 mt-2">
              <div>
                <span className="text-gray-500">المنتجون: </span>
                {contract.producers.join(', ')}
              </div>
              <div>
                <span className="text-gray-500">المستهلكون: </span>
                {contract.consumers.join(', ')}
              </div>
              <div>
                <span className="text-gray-500">المالك: </span>
                {contract.owner}
              </div>
              <div>
                <span className="text-gray-500">آخر تحديث: </span>
                {contract.lastUpdated}
              </div>
            </div>

            {contract.filePath && (
              <div className="mt-2 text-xs font-mono text-gray-600">{contract.filePath}</div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-6 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400">
        ADR-032 | مصدر البيانات: python-backend/core/contracts/*.json (3 عقود حقيقية) + 2 مخططة | ITEM_32_STATUS=LIMITED
      </div>
    </div>
  )
}
