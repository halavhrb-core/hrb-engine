/**
 * BND-33: Evidence Bridge
 * API: /api/admin/evidence (حقيقي من DB audit_logs)
 */
import { useState, useEffect } from "react";
import { Shield, RefreshCw, Search } from "lucide-react";

interface EvidenceRecord {
  id: number;
  action: string;
  resource: string;
  userId: number | null;
  tenantId: string | null;
  ipAddress: string | null;
  details: unknown;
  createdAt: string;
}

export default function EvidencePage() {
  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/evidence", {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setRecords(data.evidence || []);
      setTotal(data.total || 0);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filtered = records.filter(
    (r) =>
      !search ||
      r.action?.toLowerCase().includes(search.toLowerCase()) ||
      r.resource?.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-green-400" /> جسر الأدلة والتدقيق
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            BND-33 — سجل التدقيق الحقيقي من قاعدة البيانات
          </p>
        </div>
        <button
          onClick={fetchData}
          className="flex items-center gap-1 px-3 py-2 bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-600"
        >
          <RefreshCw className="w-4 h-4" /> تحديث
        </button>
      </div>

      <div className="bg-gray-800 rounded-xl p-4 border border-gray-700 flex items-center gap-3">
        <Search className="w-5 h-5 text-gray-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث في الأحداث..."
          className="bg-transparent text-white flex-1 outline-none text-sm"
        />
        <span className="text-gray-400 text-sm">إجمالي: {total} حدث</span>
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
          {filtered.length === 0 ? (
            <div className="text-center text-gray-500 py-12">
              <Shield className="w-12 h-12 mx-auto mb-3 text-gray-600" />
              <p>لا توجد سجلات تدقيق بعد</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-900">
                <tr>
                  {["الإجراء", "المورد", "المستخدم", "IP", "التاريخ"].map(
                    (h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-right text-gray-400 font-medium"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-700">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-750">
                    <td className="px-4 py-3 text-green-300 font-mono text-xs">
                      {r.action}
                    </td>
                    <td className="px-4 py-3 text-blue-300">{r.resource}</td>
                    <td className="px-4 py-3 text-gray-300">
                      {r.userId || "—"}
                    </td>
                    <td className="px-4 py-3 text-gray-400 font-mono text-xs">
                      {r.ipAddress || "—"}
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs">
                      {new Date(r.createdAt).toLocaleString("ar-SA")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      <div className="text-xs text-gray-600 border-t border-gray-800 pt-2">
        ADR-033 | مصدر البيانات: /api/admin/evidence (DB حقيقي) |
        ITEM_33_STATUS=REAL
      </div>
    </div>
  );
}
