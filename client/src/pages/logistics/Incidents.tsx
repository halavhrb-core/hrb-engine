import { AlertTriangle, Plus, CheckCircle } from 'lucide-react'

const incidents = [
  { id: 'INC-001', type: 'حادث مروري', severity: 'عالي', vehicle: 'أ ب ج 1234', driver: 'أحمد محمد', location: 'طريق الرياض-جدة كم 320', date: '2026-07-20', resolved: false },
  { id: 'INC-002', type: 'عطل ميكانيكي', severity: 'متوسط', vehicle: 'د ه و 5678', driver: 'خالد عبدالله', location: 'الدمام - طريق الملك فهد', date: '2026-07-19', resolved: true },
  { id: 'INC-003', type: 'تلف بضاعة', severity: 'منخفض', vehicle: 'ز ح ط 9012', driver: 'فهد سعود', location: 'مستودع جدة', date: '2026-07-18', resolved: false },
]

const severityColors: Record<string, string> = {
  'عالي': 'bg-red-100 text-red-700',
  'متوسط': 'bg-amber-100 text-amber-700',
  'منخفض': 'bg-blue-100 text-blue-700',
}

export default function Incidents() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-600" />
          <h2 className="text-lg font-semibold text-gray-800">الحوادث والبلاغات</h2>
        </div>
        <button className="flex items-center gap-1.5 bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700 transition-colors">
          <Plus className="w-4 h-4" />
          بلاغ جديد
        </button>
      </div>

      <div className="grid gap-3">
        {incidents.map((inc) => (
          <div key={inc.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${inc.resolved ? 'bg-green-100' : 'bg-red-100'}`}>
                  {inc.resolved ? <CheckCircle className="w-5 h-5 text-green-600" /> : <AlertTriangle className="w-5 h-5 text-red-600" />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm text-gray-600">{inc.id}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${severityColors[inc.severity]}`}>{inc.severity}</span>
                  </div>
                  <p className="font-medium text-gray-800 mt-1">{inc.type}</p>
                  <p className="text-xs text-gray-500 mt-1">{inc.location}</p>
                  <p className="text-xs text-gray-400 mt-1">{inc.vehicle} — {inc.driver}</p>
                </div>
              </div>
              <div className="text-left">
                <p className="text-xs text-gray-400">{inc.date}</p>
                <span className={`text-xs mt-1 inline-block ${inc.resolved ? 'text-green-600' : 'text-red-600'}`}>
                  {inc.resolved ? 'تم الحل' : 'مفتوح'}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
