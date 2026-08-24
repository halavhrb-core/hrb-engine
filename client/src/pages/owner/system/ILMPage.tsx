/**
 * BND-37: Information Lifecycle Management
 * API: /api/admin/ilm (حقيقي من DB)
 */
import { useState, useEffect } from "react";
import {
  Clock,
  Archive,
  AlertTriangle,
  CheckCircle,
  Plus,
  RefreshCw,
} from "lucide-react";

interface ILMRecord {
  id: number;
  eventType: string;
  entityType: string;
  entityId: string;
  fromState: string | null;
  toState: string;
  triggeredBy: string;
  retentionDays: number;
  expiresAt: string | null;
  createdAt: string;
}

export default function ILMPage() {
  const [records, setRecords] = useState<ILMRecord[]>([]);
  const [summary, setSummary] = useState({ total: 0, expiringIn30Days: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    eventType: "",
    entityType: "",
    entityId: "",
    fromState: "",
    toState: "",
    retentionDays: 2555,
  });
  const [submitting, setSubmitting] = useState(false);

  const requestOptions = {
    credentials: "include" as const,
    headers: { "Content-Type": "application/json" },
  };

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/ilm", requestOptions);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setRecords(data.events || []);
      setSummary(data.summary || { total: 0, expiringIn30Days: 0 });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSubmit = async () => {
    if (!form.eventType || !form.entityType || !form.entityId || !form.toState)
      return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/ilm", {
        ...requestOptions,
        method: "POST",
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setShowForm(false);
      setForm({
        eventType: "",
        entityType: "",
        entityId: "",
        fromState: "",
        toState: "",
        retentionDays: 2555,
      });
      await fetchData();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const entityTypes = [
    "ALL",
    ...Array.from(new Set(records.map((r) => r.entityType))),
  ];
  const filtered =
    filter === "ALL" ? records : records.filter((r) => r.entityType === filter);

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Archive className="w-6 h-6 text-purple-400" /> إدارة دورة حياة
            المعلومات
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            BND-37 — ILM Events من قاعدة البيانات الحقيقية
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={fetchData}
            className="flex items-center gap-1 px-3 py-2 bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-600"
          >
            <RefreshCw className="w-4 h-4" /> تحديث
          </button>
          <button
            onClick={() => setShowForm(!showForm)}
            className="flex items-center gap-1 px-3 py-2 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-500"
          >
            <Plus className="w-4 h-4" /> حدث جديد
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
          <div className="text-gray-400 text-sm">إجمالي الأحداث</div>
          <div className="text-3xl font-bold text-white mt-1">
            {summary.total}
          </div>
        </div>
        <div className="bg-gray-800 rounded-xl p-4 border border-orange-700">
          <div className="text-orange-400 text-sm flex items-center gap-1">
            <AlertTriangle className="w-4 h-4" /> تنتهي خلال 30 يوم
          </div>
          <div className="text-3xl font-bold text-orange-300 mt-1">
            {summary.expiringIn30Days}
          </div>
        </div>
      </div>

      {showForm && (
        <div className="bg-gray-800 rounded-xl p-4 border border-purple-600 space-y-3">
          <h3 className="text-white font-semibold">إضافة حدث ILM جديد</h3>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["eventType", "نوع الحدث"],
              ["entityType", "نوع الكيان"],
              ["entityId", "معرّف الكيان"],
              ["fromState", "الحالة السابقة"],
              ["toState", "الحالة الجديدة"],
            ].map(([k, l]) => (
              <div key={k}>
                <label className="text-gray-400 text-xs">{l}</label>
                <input
                  value={(form as any)[k]}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, [k]: e.target.value }))
                  }
                  className="w-full bg-gray-700 text-white rounded px-3 py-2 text-sm mt-1"
                />
              </div>
            ))}
            <div>
              <label className="text-gray-400 text-xs">أيام الاحتفاظ</label>
              <input
                type="number"
                value={form.retentionDays}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    retentionDays: parseInt(e.target.value),
                  }))
                }
                className="w-full bg-gray-700 text-white rounded px-3 py-2 text-sm mt-1"
              />
            </div>
          </div>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-500 disabled:opacity-50"
          >
            {submitting ? "جاري الحفظ..." : "حفظ"}
          </button>
        </div>
      )}

      <div className="flex gap-2 flex-wrap">
        {entityTypes.map((t) => (
          <button
            key={t}
            onClick={() => setFilter(t)}
            className={`px-3 py-1 rounded-full text-xs font-medium ${filter === t ? "bg-purple-600 text-white" : "bg-gray-700 text-gray-300 hover:bg-gray-600"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading && (
        <div className="text-center text-gray-400 py-8">
          جاري التحميل من قاعدة البيانات...
        </div>
      )}
      {error && (
        <div className="bg-red-900/30 border border-red-700 rounded-lg p-4 text-red-300 text-sm">
          خطأ: {error}
        </div>
      )}

      {!loading && !error && (
        <div className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-900">
              <tr>
                {[
                  "نوع الحدث",
                  "نوع الكيان",
                  "المعرّف",
                  "من",
                  "إلى",
                  "المشغّل",
                  "الاحتفاظ",
                  "تاريخ الإنشاء",
                ].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-3 text-right text-gray-400 font-medium"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center text-gray-500 py-8">
                    لا توجد أحداث — أضف أول حدث ILM
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-750">
                    <td className="px-4 py-3 text-white font-mono text-xs">
                      {r.eventType}
                    </td>
                    <td className="px-4 py-3 text-blue-300">{r.entityType}</td>
                    <td className="px-4 py-3 text-gray-300 font-mono text-xs">
                      {r.entityId}
                    </td>
                    <td className="px-4 py-3 text-gray-400">
                      {r.fromState || "—"}
                    </td>
                    <td className="px-4 py-3 text-green-300">{r.toState}</td>
                    <td className="px-4 py-3 text-gray-300">{r.triggeredBy}</td>
                    <td className="px-4 py-3 text-purple-300">
                      {r.retentionDays}d
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs">
                      {new Date(r.createdAt).toLocaleDateString("ar-SA")}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      <div className="text-xs text-gray-600 border-t border-gray-800 pt-2">
        ADR-037 | مصدر البيانات: /api/admin/ilm (DB حقيقي) | ITEM_37_STATUS=REAL
      </div>
    </div>
  );
}
