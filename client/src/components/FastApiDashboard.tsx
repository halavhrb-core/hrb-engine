import { useCallback, useEffect, useState } from 'react'
import { Activity, CheckCircle2, Package, RefreshCw, Snowflake, Truck, UserCheck, Users } from 'lucide-react'

import { type DashboardSummary, getFastApiDashboard } from '../services/fastapiDashboard'

const statusLabels: Record<string, string> = {
  pending: 'بانتظار التجهيز',
  loading: 'جاري التحميل',
  in_transit: 'في الطريق',
  delivered: 'تم التسليم',
  cancelled: 'ملغاة',
}

const statusStyles: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-100',
  loading: 'bg-blue-50 text-blue-700 border-blue-100',
  in_transit: 'bg-indigo-50 text-indigo-700 border-indigo-100',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  cancelled: 'bg-red-50 text-red-700 border-red-100',
}

export default function FastApiDashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const loadSummary = useCallback(async (signal?: AbortSignal) => {
    const token = localStorage.getItem('hrb_token')
    if (!token) {
      setError('انتهت جلسة الدخول؛ سجل الدخول مرة أخرى')
      setIsLoading(false)
      return
    }
    setIsLoading(true)
    setError('')
    try {
      setSummary(await getFastApiDashboard(token, signal))
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === 'AbortError') return
      setError(loadError instanceof Error ? loadError.message : 'تعذر تحميل لوحة التحكم')
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadSummary(controller.signal)
    return () => controller.abort()
  }, [loadSummary])

  const cards = summary ? [
    {
      title: 'الشحنات',
      value: summary.shipments.total,
      icon: Package,
      iconStyle: 'bg-indigo-600',
      details: [
        { icon: Activity, label: `${summary.shipments.active} نشطة الآن` },
        { icon: CheckCircle2, label: `${summary.shipments.secondary} مكتملة` },
      ],
    },
    {
      title: 'الأسطول',
      value: summary.fleet.total,
      icon: Truck,
      iconStyle: 'bg-emerald-600',
      details: [
        { icon: Activity, label: `${summary.fleet.active} في الخدمة` },
        { icon: Snowflake, label: `${summary.fleet.secondary} مبردة` },
      ],
    },
    {
      title: 'المستخدمون',
      value: summary.users.total,
      icon: Users,
      iconStyle: 'bg-sky-600',
      details: [
        { icon: UserCheck, label: `${summary.users.active} حساب نشط` },
        { icon: Truck, label: `${summary.users.secondary} سائق` },
      ],
    },
  ] : []

  return (
    <div className="min-h-full bg-slate-50/70 p-4 md:p-7" dir="rtl">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-4 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-1 text-xs font-bold text-blue-600">نظرة تشغيلية مباشرة</p>
            <h1 className="text-2xl font-black text-slate-900">لوحة تحكم برق غيث</h1>
            <p className="mt-1 text-sm text-slate-500">حالة الشحنات والأسطول والمستخدمين من قاعدة البيانات</p>
          </div>
          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:border-blue-200 hover:text-blue-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            تحديث البيانات
          </button>
        </header>

        {error && (
          <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm font-semibold text-red-700">
            {error}
          </div>
        )}

        {isLoading && !summary ? (
          <div className="grid gap-4 md:grid-cols-3" aria-label="جاري تحميل المؤشرات">
            {[0, 1, 2].map(item => <div key={item} className="h-44 animate-pulse rounded-2xl bg-slate-200/70" />)}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {cards.map(card => (
              <section key={card.title} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-bold text-slate-500">{card.title}</p>
                    <p className="mt-2 text-4xl font-black text-slate-900">{card.value.toLocaleString('ar-SA')}</p>
                  </div>
                  <div className={`rounded-xl p-3 text-white ${card.iconStyle}`}><card.icon className="h-6 w-6" /></div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
                  {card.details.map(detail => (
                    <div key={detail.label} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                      <detail.icon className="h-3.5 w-3.5 text-slate-400" />{detail.label}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {summary && (
          <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
              <Activity className="h-5 w-5 text-blue-600" />
              <h2 className="font-black text-slate-900">آخر الشحنات</h2>
            </div>
            {summary.recent_shipments.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">لا توجد شحنات مسجلة حتى الآن.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr><th className="px-5 py-3 text-right">الشحنة</th><th className="px-5 py-3 text-right">المسار</th><th className="px-5 py-3 text-right">التقدم</th><th className="px-5 py-3 text-right">الحالة</th></tr>
                  </thead>
                  <tbody>
                    {summary.recent_shipments.map(shipment => (
                      <tr key={shipment.id} className="border-t border-slate-100">
                        <td className="px-5 py-4 font-mono text-xs font-bold text-slate-700">{shipment.id.slice(0, 8)}</td>
                        <td className="px-5 py-4 font-semibold text-slate-700">{shipment.from_location || '—'} ← {shipment.to_location || '—'}</td>
                        <td className="px-5 py-4"><div className="flex items-center gap-2"><div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${shipment.progress}%` }} /></div><span className="text-xs text-slate-500">{shipment.progress}%</span></div></td>
                        <td className="px-5 py-4"><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${statusStyles[shipment.status]}`}>{statusLabels[shipment.status]}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
