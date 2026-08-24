/**
 * BND-36: Dead Letter Queue
 * API: /api/admin/dlq (حقيقي من DB)
 */
import { useState, useEffect } from "react";
import { AlertCircle, RefreshCw, CheckCircle, RotateCcw } from "lucide-react";

interface DLQMessage {
  id: number;
  messageId: string;
  queue: string;
  payload: unknown;
  errorMessage: string | null;
  errorCode: string | null;
  attemptCount: number;
  maxAttempts: number;
  status: "pending" | "retrying" | "resolved" | "abandoned";
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

const STATUS_COLORS: Record<string, string> = {
  pending: "text-yellow-400 bg-yellow-900/30",
  retrying: "text-blue-400 bg-blue-900/30",
  resolved: "text-green-400 bg-green-900/30",
  abandoned: "text-red-400 bg-red-900/30",
};

export default function DLQPage() {
  const [messages, setMessages] = useState<DLQMessage[]>([]);
  const [summary, setSummary] = useState({
    pending: 0,
    retrying: 0,
    resolved: 0,
    abandoned: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  const requestOptions = {
    credentials: "include" as const,
    headers: { "Content-Type": "application/json" },
  };

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/dlq", requestOptions);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setMessages(data.messages || []);
      setSummary(
        data.summary || { pending: 0, retrying: 0, resolved: 0, abandoned: 0 },
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAction = async (id: number, action: "retry" | "resolve") => {
    setActionLoading(id);
    try {
      const res = await fetch(`/api/admin/dlq/${id}/${action}`, {
        ...requestOptions,
        method: "POST",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchData();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <AlertCircle className="w-6 h-6 text-red-400" /> قائمة الرسائل
            الفاشلة (DLQ)
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            BND-36 — Dead Letter Queue من قاعدة البيانات الحقيقية
          </p>
        </div>
        <button
          onClick={fetchData}
          className="flex items-center gap-1 px-3 py-2 bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-600"
        >
          <RefreshCw className="w-4 h-4" /> تحديث
        </button>
      </div>

      <div className="grid grid-cols-4 gap-4">
        {[
          ["pending", "معلق", "yellow"],
          ["retrying", "يُعاد", "blue"],
          ["resolved", "محلول", "green"],
          ["abandoned", "مهجور", "red"],
        ].map(([k, l, c]) => (
          <div
            key={k}
            className={`bg-gray-800 rounded-xl p-4 border border-${c}-700`}
          >
            <div className={`text-${c}-400 text-sm`}>{l}</div>
            <div className={`text-3xl font-bold text-${c}-300 mt-1`}>
              {(summary as any)[k]}
            </div>
          </div>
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
          {messages.length === 0 ? (
            <div className="text-center text-gray-500 py-12">
              <CheckCircle className="w-12 h-12 mx-auto mb-3 text-green-500" />
              <p>لا توجد رسائل فاشلة — النظام يعمل بشكل سليم</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-900">
                <tr>
                  {[
                    "Queue",
                    "معرّف الرسالة",
                    "الخطأ",
                    "المحاولات",
                    "الحالة",
                    "الإجراء",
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
                {messages.map((m) => (
                  <tr key={m.id} className="hover:bg-gray-750">
                    <td className="px-4 py-3 text-blue-300 font-mono text-xs">
                      {m.queue}
                    </td>
                    <td className="px-4 py-3 text-gray-300 font-mono text-xs">
                      {m.messageId.slice(0, 16)}...
                    </td>
                    <td className="px-4 py-3 text-red-300 text-xs max-w-xs truncate">
                      {m.errorMessage || "—"}
                    </td>
                    <td className="px-4 py-3 text-gray-300">
                      {m.attemptCount}/{m.maxAttempts}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_COLORS[m.status]}`}
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {m.status !== "resolved" && (
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleAction(m.id, "retry")}
                            disabled={actionLoading === m.id}
                            className="px-2 py-1 bg-blue-700 text-white rounded text-xs hover:bg-blue-600 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => handleAction(m.id, "resolve")}
                            disabled={actionLoading === m.id}
                            className="px-2 py-1 bg-green-700 text-white rounded text-xs hover:bg-green-600 disabled:opacity-50"
                          >
                            <CheckCircle className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      <div className="text-xs text-gray-600 border-t border-gray-800 pt-2">
        ADR-036 | مصدر البيانات: /api/admin/dlq (DB حقيقي) | ITEM_36_STATUS=REAL
      </div>
    </div>
  );
}
